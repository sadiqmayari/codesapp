import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { boardOfUser, rankedUser } from '../../common/auth/access';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureService } from '../../common/services/feature.service';
import { AgentPerformanceService } from '../../common/services/agent-performance.service';
import { runsBackground } from '../../common/utils/process-role';
import { InboxGateway } from '../inbox/inbox.gateway';
import { CommissionsService } from '../commissions/commissions.service';
import { GamificationService } from '../gamification/gamification.service';
import { InternalChatService } from '../internal-chat/internal-chat.service';
import { addDays, dayKind, localParts, resolveWeeklyOff } from '../attendance/schedule';
import { PerformanceCoachService, weekKey } from './performance-coach.service';
import { PerformanceService, boardOf } from './performance.service';
import {
  ACHIEVEMENTS,
  AchievementInput,
  DEFAULT_OPS_POINTS,
  earnedAchievements,
  opsPoints,
  packAccuracy,
  pickShoutout,
  rankOf,
  returnRate,
  salesPoints,
} from './performance-math';

const TICK_MS = 30 * 60_000;
/** First run per tenant snapshots this many finished days (XP + streak history). */
const FIRST_RUN_DAYS = 35;

/**
 * Performance background work — WORKER process only (`runsBackground()`):
 *  - one ledger backfill per tenant per process start (INSERT IGNORE, cheap)
 *  - freeze ended contests
 *  - nightly snapshot of each finished tenant day (points → XP, active →
 *    streaks, month-to-date rank → rank movement), then achievements
 *  - weekly AI coach (Monday from 09:00 tenant time)
 * Every step is per-tenant try/catch: one tenant can't stop the others.
 */
@Injectable()
export class PerformanceWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(PerformanceWorkerService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private boot: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private backfilled = new Set<number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeatureService,
    private readonly perf: AgentPerformanceService,
    private readonly hub: PerformanceService,
    private readonly coach: PerformanceCoachService,
    private readonly commissions: CommissionsService,
    private readonly game: GamificationService,
    private readonly gateway: InboxGateway,
    private readonly teamChat: InternalChatService,
  ) {}

  onModuleInit() {
    if (!runsBackground()) return;
    this.boot = setTimeout(() => void this.tick(), 90_000);
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.boot) clearTimeout(this.boot);
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const ids = await this.features.companiesWith('leaderboard');
      for (const companyId of ids) {
        try {
          await this.forCompany(companyId);
        } catch (e) {
          this.log.warn(`performance tick co=${companyId}: ${e instanceof Error ? e.message : e}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async forCompany(companyId: number) {
    if (!this.backfilled.has(companyId)) {
      // Older orders/confirmations/bookings → the one ledger (idempotent).
      await this.commissions.backfill(companyId).catch(() => undefined);
      this.backfilled.add(companyId);
    }
    // Contest ended → announce the winners (or the team goal) once.
    const ended = await this.game.freezeEndedContests(companyId).catch(() => []);
    for (const c of ended) {
      this.emit(companyId, {
        kind: 'contest_ended',
        contest: c.name,
        text: c.goalMet != null ? (c.goalMet ? 'Team goal reached!' : 'Team goal missed') : c.winners.length ? `Winner: ${c.winners.join(', ')}` : 'No winner',
      });
    }
    await this.contestLive(companyId).catch(() => undefined);
    // Targets: hit / behind pace — once per person × target × period.
    const tEvents = await this.game.targetEvents(companyId).catch(() => []);
    for (const t of tEvents) {
      if (t.kind === 'hit') this.emit(companyId, { kind: 'target_hit', userId: t.userId, text: t.label });
      else this.emitTo([t.userId], { kind: 'target_behind', userId: t.userId, text: t.label });
    }
    const co = await this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
    const tz = co?.timezone ?? null;
    await this.snapshots(companyId, tz);
    await this.weeklyCoach(companyId, tz);
  }

  private emit(companyId: number, payload: Record<string, unknown>) {
    try {
      this.gateway.emitToCompany(companyId, 'performance.event', { ...payload, at: new Date().toISOString() });
    } catch {
      /* socket down */
    }
  }

  private emitTo(userIds: number[], payload: Record<string, unknown>) {
    try {
      this.gateway.emitToUsers(userIds, 'performance.event', { ...payload, at: new Date().toISOString() });
    } catch {
      /* socket down */
    }
  }

  /** Last seen leader / goal state per active contest (this worker process). */
  private contestSeen = new Map<number, { leader: number | null; goal: boolean; started: boolean }>();

  /**
   * Live contest moments: started, a new leader, team goal reached. The first
   * look at a contest after a restart only records state (no spam).
   */
  private async contestLive(companyId: number) {
    const owner = { userId: 0, companyId, role: 'owner' };
    const list = await this.game.contests(owner);
    for (const c of list) {
      if (c.status !== 'active') continue;
      const prev = this.contestSeen.get(c.id);
      const leader = c.leader?.userId ?? null;
      const goal = !!c.team?.goalMet;
      const startedRecently = Date.now() - new Date(c.startsAt).getTime() < 40 * 60_000;
      if (!prev) {
        if (startedRecently) this.emit(companyId, { kind: 'contest_started', contest: c.name, text: c.metricLabel });
      } else {
        if (c.mode === 'ranked' && leader && leader !== prev.leader && c.leader)
          this.emit(companyId, { kind: 'contest_lead', contest: c.name, userId: leader, name: c.leader.name });
        if (goal && !prev.goal) this.emit(companyId, { kind: 'contest_goal', contest: c.name, text: 'Team goal reached!' });
      }
      this.contestSeen.set(c.id, { leader, goal, started: true });
    }
  }

  // ── nightly snapshots ─────────────────────────────────────────────────
  private async snapshots(companyId: number, tz: string | null) {
    const today = localParts(new Date(), tz).dateStr;
    const yesterday = addDays(today, -1);
    const last = await this.prisma.performanceDailySnapshot.findFirst({
      where: { company_id: companyId },
      orderBy: { day: 'desc' },
      select: { day: true },
    });
    const lastDay = last ? last.day.toISOString().slice(0, 10) : addDays(yesterday, -FIRST_RUN_DAYS);
    if (lastDay >= yesterday) {
      await this.ensureShoutout(companyId, tz, yesterday);
      return;
    }
    let d = addDays(lastDay, 1);
    let n = 0;
    while (d <= yesterday && n < FIRST_RUN_DAYS) {
      await this.snapshotDay(companyId, tz, d, d === yesterday);
      d = addDays(d, 1);
      n++;
    }
    await this.achievements(companyId, tz);
    await this.ensureShoutout(companyId, tz, yesterday);
  }

  /** Days already checked for a shout-out in this process (no re-query every tick). */
  private shoutChecked = new Set<string>();

  /** Yesterday's top seller / top packer — computed and posted once per tenant day. */
  private async ensureShoutout(companyId: number, tz: string | null, day: string) {
    const key = `${companyId}:${day}`;
    if (this.shoutChecked.has(key)) return;
    this.shoutChecked.add(key);
    const done = await this.prisma.performanceInsight.findUnique({
      where: { company_id_user_id_week: { company_id: companyId, user_id: -1, week: day } },
      select: { id: true },
    });
    if (done) return;
    const { from, to } = this.hub.dayBounds(day, tz);
    const [team, game, users] = await Promise.all([
      this.perf.team(companyId, from, to),
      this.game.getConfig(companyId),
      this.prisma.user.findMany({
        where: { company_id: companyId, status: { not: 'suspended' } },
        select: { id: true, name: true, role: true, role_template: true, permission_overrides: true },
      }),
    ]);
    const byId = new Map(team.rows.map((r) => [r.userId, r]));
    const pick = pickShoutout(
      users.filter((u) => rankedUser(u)).map((u) => {
        const r = byId.get(u.id);
        return {
          userId: u.id,
          name: u.name,
          board: boardOfUser(u),
          kept: r?.sales.kept ?? 0,
          net: r?.sales.net ?? 0,
          packed: r?.ops.packed ?? 0,
        };
      }),
    );
    await this.shoutout(companyId, day, pick, game.visibility.shareSales, team.currency).catch((e) =>
      this.log.warn(`shoutout co=${companyId}: ${e instanceof Error ? e.message : e}`),
    );
  }

  private async snapshotDay(companyId: number, tz: string | null, day: string, withRank: boolean) {
    const { from, to } = this.hub.dayBounds(day, tz);
    const [team, game, users] = await Promise.all([
      this.perf.team(companyId, from, to, { withChats: true }),
      this.game.getConfig(companyId),
      this.prisma.user.findMany({
        where: { company_id: companyId, status: { not: 'suspended' } },
        select: { id: true, role: true },
      }),
    ]);
    const pc = { ...game.points, fastSec: game.speed.fastSec, slowSec: game.speed.slowSec };
    const byId = new Map(team.rows.map((r) => [r.userId, r]));
    const eligible = users.filter((u) => rankedUser(u));

    // Month-to-date ranks only for the newest day (rank movement arrows).
    const monthRank = new Map<string, Map<number, { points: number; rank: number }>>();
    if (withRank) {
      const mStart = this.hub.dayBounds(`${day.slice(0, 7)}-01`, tz).from;
      const mtd = await this.perf.team(companyId, mStart, to, { withChats: true });
      const mById = new Map(mtd.rows.map((r) => [r.userId, r]));
      for (const board of ['sales', 'ops'] as const) {
        const pts = eligible
          .filter((u) => boardOfUser(u) === board)
          .map((u) => {
            const r = mById.get(u.id);
            const p = !r ? 0 : board === 'ops' ? opsPoints(r.ops, DEFAULT_OPS_POINTS) : salesPoints({ kept: r.sales.kept, carts: r.sales.carts, net: r.sales.net, chats: r.chats, replies: r.replies, medianRespSec: r.medianRespSec }, pc);
            return { userId: u.id, value: Math.round(p) };
          });
        const ranks = rankOf(pts);
        monthRank.set(board, new Map(pts.map((p) => [p.userId, { points: p.value, rank: ranks.get(p.userId) ?? 0 }])));
      }
    }

    const rows = eligible.map((u) => {
      const board = boardOfUser(u);
      const r = byId.get(u.id);
      const pts = !r
        ? 0
        : board === 'ops'
          ? opsPoints(r.ops, DEFAULT_OPS_POINTS)
          : salesPoints({ kept: r.sales.kept, carts: r.sales.carts, net: r.sales.net, chats: r.chats, replies: r.replies, medianRespSec: r.medianRespSec }, pc);
      const active = !!r && (board === 'ops' ? r.ops.packed + r.ops.booked + r.ops.returnsReceived > 0 : r.sales.placed + r.confirmed > 0);
      const m = monthRank.get(board)?.get(u.id);
      return {
        company_id: companyId,
        user_id: u.id,
        day: new Date(`${day}T00:00:00.000Z`),
        board,
        day_points: Math.round(pts),
        month_points: m?.points ?? 0,
        rank: m?.rank ?? 0,
        active,
      };
    });
    if (rows.length) await this.prisma.performanceDailySnapshot.createMany({ data: rows, skipDuplicates: true });
  }

  /**
   * Post the shout-out ONCE per tenant day: the insights row (user_id -1,
   * week = the day) is the once-only guard and what the hub banner reads.
   * Money is in the card only when the tenant shares sales with agents.
   */
  private async shoutout(
    companyId: number,
    day: string,
    pick: ReturnType<typeof pickShoutout>,
    shareSales: boolean,
    currency: string | null,
  ) {
    if (!pick.sales && !pick.ops) return;
    const data = {
      day,
      currency,
      sales: pick.sales ? { ...pick.sales, net: shareSales ? pick.sales.net : null } : null,
      ops: pick.ops,
    };
    try {
      await this.prisma.performanceInsight.create({
        data: { company_id: companyId, user_id: -1, week: day, data: { ...data, sales: pick.sales } as never },
      });
    } catch {
      return; // already posted for this day
    }
    this.emit(companyId, {
      kind: 'top_seller',
      userId: pick.sales?.userId ?? pick.ops!.userId,
      name: pick.sales?.name ?? pick.ops!.name,
      text: pick.sales ? `${pick.sales.orders} orders` : `${pick.ops!.packed} parcels packed`,
    });
    const parts: string[] = [];
    if (data.sales) parts.push(`Top seller: ${data.sales.name} (${data.sales.orders} orders${data.sales.net != null ? `, ${currency ?? 'Rs'} ${data.sales.net.toLocaleString('en-US')}` : ''})`);
    if (data.ops) parts.push(`Top packer: ${data.ops.name} (${data.ops.packed} parcels)`);
    await this.teamChat.postShoutout(
      companyId,
      pick.sales?.userId ?? pick.ops!.userId,
      `🏆 Yesterday's stars — ${parts.join(' · ')}`,
      { kind: 'top_seller', ...data },
    );
  }

  // ── achievements ──────────────────────────────────────────────────────
  private async achievements(companyId: number, tz: string | null) {
    const today = localParts(new Date(), tz).dateStr;
    const users = await this.prisma.user.findMany({
      where: { company_id: companyId, status: { not: 'suspended' } },
      select: { id: true, name: true, role: true, role_template: true, permission_overrides: true },
    });
    const eligible = users.filter((u) => rankedUser(u));
    if (!eligible.length) return;
    const have = await this.prisma.agentAchievement.findMany({
      where: { company_id: companyId },
      select: { user_id: true, key: true },
    });
    const got = new Set(have.map((h) => `${h.user_id}:${h.key}`));
    const lifeFrom = new Date(Date.now() - 365 * 86_400_000);
    const monthFrom = this.hub.dayBounds(`${today.slice(0, 7)}-01`, tz).from;
    const weekFrom = this.hub.dayBounds(addDays(today, -7), tz).from;
    const now = new Date();
    const [life, month, week, wins] = await Promise.all([
      this.perf.team(companyId, lifeFrom, now),
      this.perf.team(companyId, monthFrom, now),
      this.perf.team(companyId, weekFrom, now, { withChats: true }),
      this.game.contestWins(companyId),
    ]);
    const L = new Map(life.rows.map((r) => [r.userId, r]));
    const M = new Map(month.rows.map((r) => [r.userId, r]));
    const W = new Map(week.rows.map((r) => [r.userId, r]));
    const streakBy = await this.streaks(companyId);

    const fresh: { user_id: number; key: string; name: string }[] = [];
    for (const u of eligible) {
      const board = boardOfUser(u);
      const l = L.get(u.id);
      const m = M.get(u.id);
      const w = W.get(u.id);
      const confirmedOfMine = l ? Math.min(l.confirmed, l.sales.kept) : 0;
      const input: AchievementInput = {
        board,
        lifetimeKept: l?.sales.kept ?? 0,
        lifetimeCarts: l?.sales.carts ?? 0,
        lifetimePacked: l?.ops.packed ?? 0,
        packAccuracy: l ? packAccuracy(l.ops) : null,
        streak: streakBy.get(`${u.id}:${board}`) ?? 0,
        bestWeekMedianRespSec: w && w.replies >= 50 ? w.medianRespSec : null,
        monthReturnRate: m ? returnRate(m.sales) : null,
        monthShipped: m ? m.sales.shipped : 0,
        confirmRate: l && l.sales.kept ? confirmedOfMine / l.sales.kept : null,
        contestWins: wins.get(u.id) ?? 0,
      };
      for (const key of earnedAchievements(input)) {
        if (!got.has(`${u.id}:${key}`)) fresh.push({ user_id: u.id, key, name: u.name });
      }
    }
    if (!fresh.length) return;
    await this.prisma.agentAchievement.createMany({
      data: fresh.map((f) => ({ company_id: companyId, user_id: f.user_id, key: f.key })),
      skipDuplicates: true,
    });
    const names = new Map(ACHIEVEMENTS.map((a) => [a.key, a.name]));
    for (const f of fresh) {
      try {
        this.gateway.emitToCompany(companyId, 'performance.event', {
          kind: 'achievement',
          userId: f.user_id,
          achievement: names.get(f.key) ?? f.key,
          at: new Date().toISOString(),
        });
      } catch {
        /* socket down */
      }
    }
  }

  /** Current streak per user×board from the snapshots (newest first). Days
   *  off (weekly off, holidays) neither break nor extend a streak. */
  private async streaks(companyId: number): Promise<Map<string, number>> {
    const since = new Date(Date.now() - 70 * 86_400_000);
    const [rows, co, hol] = await Promise.all([
      this.prisma.performanceDailySnapshot.findMany({
        where: { company_id: companyId, day: { gte: since } },
        select: { user_id: true, board: true, day: true, active: true },
        orderBy: { day: 'desc' },
      }),
      this.prisma.company.findUnique({ where: { id: companyId }, select: { attendance_weekly_off: true } }),
      this.prisma.attendanceHoliday.findMany({ where: { company_id: companyId, date: { gte: since } }, select: { date: true } }),
    ]);
    const cal = {
      weeklyOff: resolveWeeklyOff(co?.attendance_weekly_off, [0]),
      holidays: new Set(hol.map((h) => h.date.toISOString().slice(0, 10))),
    };
    const out = new Map<string, number>();
    const done = new Set<string>();
    for (const r of rows) {
      const k = `${r.user_id}:${r.board}`;
      if (done.has(k)) continue;
      if (dayKind(r.day.toISOString().slice(0, 10), cal) !== 'work') continue;
      if (r.active) out.set(k, (out.get(k) ?? 0) + 1);
      else done.add(k);
    }
    return out;
  }

  // ── weekly coach ──────────────────────────────────────────────────────
  private async weeklyCoach(companyId: number, tz: string | null) {
    const lp = localParts(new Date(), tz);
    const week = weekKey(lp.dateStr);
    if (lp.minutes < 9 * 60) return;
    const exists = await this.prisma.performanceInsight.findUnique({
      where: { company_id_user_id_week: { company_id: companyId, user_id: 0, week } },
      select: { id: true },
    });
    if (exists) return;
    await this.coach.build(companyId, 0, week);
    const agents = await this.prisma.user.findMany({
      where: { company_id: companyId, status: 'active', role: { in: ['agent', 'fulfillment', 'member'] as never } },
      select: { id: true },
    });
    for (const a of agents) await this.coach.build(companyId, a.id, week).catch(() => undefined);
  }
}
