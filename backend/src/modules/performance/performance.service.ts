import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { boardOfUser, rankedUser } from '../../common/auth/access';
import { PrismaService } from '../../prisma/prisma.service';
import { AgentPerf, AgentPerformanceService, DayStats } from '../../common/services/agent-performance.service';
import { isPrivileged } from '../../common/auth/roles';
import { GamificationService } from '../gamification/gamification.service';
import { CommissionsService } from '../commissions/commissions.service';
import { addDays, localParts, localTimeToInstant, monthBounds, resolveWeeklyOff, dayKind } from '../attendance/schedule';
import {
  ACHIEVEMENTS,
  DEFAULT_OPS_POINTS,
  conversionOf,
  levelOf,
  opsPoints,
  packAccuracy,
  projectMonth,
  rankOf,
  salesGap,
  returnRate,
  salesPoints,
  streakOf,
} from './performance-math';

export type Board = 'sales' | 'ops';
export type Viewer = { userId: number; companyId: number; role: string };

const MAX_RANGE_DAYS = 400;
const OPS_ROLES = new Set(['fulfillment', 'member']);
/** Run the team, don't compete in it. */
const HR = 'hr_manager';

/** Which board a person competes on. */
export function boardOf(role: string): Board {
  return OPS_ROLES.has(role) ? 'ops' : 'sales';
}

@Injectable()
export class PerformanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perf: AgentPerformanceService,
    private readonly game: GamificationService,
    private readonly commissions: CommissionsService,
  ) {}

  // ── helpers ────────────────────────────────────────────────────────────
  range(fromIn?: string, toIn?: string): { from: Date; to: Date } {
    const now = new Date();
    const parse = (v: string | undefined, fb: Date) => {
      const d = v ? new Date(v) : null;
      return d && !Number.isNaN(d.getTime()) ? d : fb;
    };
    let to = parse(toIn, now);
    let from = parse(fromIn, new Date(to.getTime() - 30 * 86_400_000));
    if (from > to) [from, to] = [to, from];
    if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * 86_400_000)
      from = new Date(to.getTime() - MAX_RANGE_DAYS * 86_400_000);
    return { from, to };
  }

  private async company(companyId: number) {
    return this.prisma.company.findUnique({
      where: { id: companyId },
      select: { timezone: true, attendance_weekly_off: true },
    });
  }

  /** Days (tenant YYYY-MM-DD) covering [from, to), capped to the last 62. */
  private days(from: Date, to: Date, tz: string | null): string[] {
    const last = localParts(new Date(to.getTime() - 1), tz).dateStr;
    let d = localParts(from, tz).dateStr;
    const out: string[] = [];
    while (d <= last && out.length < 400) {
      out.push(d);
      d = addDays(d, 1);
    }
    return out.slice(-62);
  }

  private dayValue(d: DayStats | undefined, board: Board, metric: string): number {
    if (!d) return 0;
    if (board === 'ops') return metric === 'booked' ? d.booked : metric === 'returns' ? d.returnsReceived : d.packed;
    if (metric === 'orders') return d.kept;
    if (metric === 'confirmed') return d.confirmed;
    return d.net;
  }

  private async pointsConfig(companyId: number) {
    const g = await this.game.getConfig(companyId);
    return { ...g.points, fastSec: g.speed.fastSec, slowSec: g.speed.slowSec, visibility: g.visibility };
  }

  /** Agents see colleagues' sales / commission when the tenant shares them. */
  private shares(viewer: Viewer, board: Board, vis: { shareSales: boolean; shareCommission: boolean }) {
    const agent = viewer.role === 'agent' && board === 'sales';
    return { sales: agent && vis.shareSales, commission: agent && vis.shareCommission };
  }

  /** Tenant month (YYYY-MM) that contains `from` — commission follows the picked period. */
  private monthOf(from: Date, tz: string | null) {
    return localParts(from, tz).dateStr.slice(0, 7);
  }

  /** Month-end projection of an amount earned so far in `month` (null = month over / too early). */
  private projector(month: string, tz: string | null) {
    const b = monthBounds(month);
    const start = localTimeToInstant(b.from, '00:00', tz).getTime();
    const end = localTimeToInstant(addDays(b.to, 1), '00:00', tz).getTime();
    const elapsed = Date.now() - start;
    return (amount: number | null | undefined) => (amount == null ? null : projectMonth(amount, elapsed, end - start));
  }

  private pointsOf(r: AgentPerf, board: Board, pc: Awaited<ReturnType<PerformanceService['pointsConfig']>>): number {
    if (board === 'ops') return opsPoints(r.ops, DEFAULT_OPS_POINTS);
    return salesPoints(
      { kept: r.sales.kept, carts: r.sales.carts, net: r.sales.net, chats: r.chats, replies: r.replies, medianRespSec: r.medianRespSec },
      pc,
    );
  }

  private activeOn(r: AgentPerf | undefined, board: Board): boolean {
    if (!r) return false;
    return board === 'ops'
      ? r.ops.packed + r.ops.booked + r.ops.returnsReceived > 0
      : r.sales.placed + r.confirmed > 0;
  }

  /** What each role may see on a board. */
  private assertBoard(viewer: Viewer, board: Board) {
    if (isPrivileged(viewer.role) || viewer.role === HR) return;
    if (board === 'sales' && viewer.role !== 'agent') throw new ForbiddenException('Not available for your role');
    if (board === 'ops' && !OPS_ROLES.has(viewer.role)) throw new ForbiddenException('Not available for your role');
  }

  /**
   * Strip money a viewer may not see. Agents see colleagues' sales only when the
   * tenant shares them (Settings → Competition → "Show team sales to agents").
   */
  private canSeeMoney(viewer: Viewer, userId: number, board: Board, sharedSales = false): boolean {
    if (isPrivileged(viewer.role)) return true;
    if (viewer.userId === userId) return true;
    if (viewer.role === HR) return board === 'ops'; // HR: no sales money
    return sharedSales;
  }

  // ── team board ─────────────────────────────────────────────────────────
  async team(viewer: Viewer, q: { from?: string; to?: string; board?: string; storeId?: number }) {
    const board: Board = q.board === 'ops' ? 'ops' : 'sales';
    this.assertBoard(viewer, board);
    const { from, to } = this.range(q.from, q.to);
    const companyId = viewer.companyId;
    const co = await this.company(companyId);
    const tz = co?.timezone ?? null;

    const [team, pc, roster, series, snaps, xp, board60, commission] = await Promise.all([
      this.perf.team(companyId, from, to, { storeId: q.storeId, withChats: board === 'sales' }),
      this.pointsConfig(companyId),
      this.prisma.user.findMany({
        where: { company_id: companyId, status: { not: 'suspended' }, role: { not: 'super_admin' as never } },
        select: { id: true, name: true, role: true, role_template: true, permission_overrides: true },
      }),
      this.perf.series(companyId, from, to, tz),
      this.yesterdayRanks(companyId, board, tz),
      this.xpByUser(companyId, board),
      this.recentActivity(companyId, board, tz),
      isPrivileged(viewer.role) || viewer.role === HR || (viewer.role === 'agent' && board === 'sales')
        ? this.commissionTotals(companyId, viewer, tz, from)
        : Promise.resolve(null),
    ]);
    const share = this.shares(viewer, board, pc.visibility);
    const agentViewer = viewer.role === 'agent';
    const seeTeamMoney = isPrivileged(viewer.role) || share.sales;
    const byId = new Map(team.rows.map((r) => [r.userId, r]));
    const days = this.days(from, to, tz);
    const project = this.projector(this.monthOf(from, tz), tz);
    const calendar = await this.calendar(companyId, co?.attendance_weekly_off);

    const eligible = roster.filter((u) => {
      if (!rankedUser(u)) return false;
      const r = byId.get(u.id);
      if (board === 'ops') return boardOfUser(u) === 'ops' || this.activeOn(r, 'ops');
      return boardOfUser(u) === 'sales' || this.activeOn(r, 'sales') || (r?.replies ?? 0) > 0;
    });

    const scored = eligible.map((u) => {
      const r = byId.get(u.id) ?? this.blankPerf(u);
      return { u, r, points: Math.round(this.pointsOf(r, board, pc)) };
    });
    const ranks = rankOf(scored.map((x) => ({ userId: x.u.id, value: x.points })));
    const gb = board === 'sales' ? await this.game.leaderboard(companyId, from, to).catch(() => null) : null;
    const badgesBy = new Map((gb?.rows ?? []).map((b) => [b.userId, b.badges]));

    const rows = scored
      .map(({ u, r, points }) => {
        const rank = ranks.get(u.id) ?? 0;
        const prev = snaps.get(u.id);
        const money = this.canSeeMoney(viewer, u.id, board, share.sales);
        const seeCommission = agentViewer ? u.id === viewer.userId || share.commission : money;
        const lvl = levelOf((xp.get(u.id) ?? 0) + points);
        const userSeries = series.get(u.id);
        const spark = days.slice(-30).map((d) => this.dayValue(userSeries?.get(d), board, board === 'ops' ? 'packed' : money ? 'net' : 'orders'));
        const streak = streakOf(this.streakDays(board60.get(u.id), userSeries, calendar, tz, board));
        const rr = returnRate(r.sales);
        return {
          userId: u.id,
          name: u.name,
          role: u.role,
          rank,
          move: prev != null ? prev - rank : null,
          points,
          level: lvl.level,
          levelTitle: lvl.title,
          streak,
          spark,
          sales: money
            ? r.sales
            : {
                placed: r.sales.placed, kept: r.sales.kept, shipped: r.sales.shipped, delivered: r.sales.delivered,
                returned: r.sales.returned, cancelled: r.sales.cancelled, carts: r.sales.carts,
                inTransit: r.sales.inTransit, notShipped: r.sales.notShipped, failedOut: r.sales.failedOut, returnedBack: r.sales.returnedBack,
              },
          moneyHidden: !money,
          confirmed: r.confirmed,
          ops: r.ops,
          packAccuracy: packAccuracy(r.ops),
          chats: r.chats,
          replies: r.replies,
          medianRespSec: r.medianRespSec,
          returnRate: rr,
          conversionRate: conversionOf(r.sales.kept, r.chats),
          commission: seeCommission && commission ? commission.get(u.id) ?? 0 : null,
          /** Month-end commission at the current pace (current month only). */
          commissionProjected: seeCommission && commission ? project(commission.get(u.id) ?? 0) : null,
          badges: badgesBy.get(u.id) ?? [],
        };
      })
      .sort((a, b) => a.rank - b.rank || (b.sales.kept ?? 0) - (a.sales.kept ?? 0) || a.name.localeCompare(b.name));

    // Team totals (privileged/HR only for money).
    const all = rows.map((x) => byId.get(x.userId)).filter((x): x is AgentPerf => !!x);
    const sum = (f: (r: AgentPerf) => number) => all.reduce((t, r) => t + f(r), 0);
    const totals = {
      placed: sum((r) => r.sales.placed),
      kept: sum((r) => r.sales.kept),
      confirmed: sum((r) => r.confirmed),
      delivered: sum((r) => r.sales.delivered),
      shipped: sum((r) => r.sales.shipped),
      returned: sum((r) => r.sales.returned),
      packed: sum((r) => r.ops.packed),
      booked: sum((r) => r.ops.booked),
      returnsReceived: sum((r) => r.ops.returnsReceived),
      net: seeTeamMoney ? Math.round(sum((r) => r.sales.net)) : null,
      deliveredValue: seeTeamMoney ? Math.round(sum((r) => r.sales.deliveredValue)) : null,
      commission: commission && (!agentViewer || share.commission) ? Math.round([...commission.values()].reduce((a, b) => a + b, 0)) : null,
      commissionProjected:
        commission && (!agentViewer || share.commission) ? project([...commission.values()].reduce((a, b) => a + b, 0)) : null,
      medianRespSec: this.median(all.map((r) => r.medianRespSec).filter((v): v is number => v != null)),
    };
    // Order funnel for the whole board: counts for everyone, after-discount
    // amounts for owners/admins (and agents when the tenant shares sales).
    const money = seeTeamMoney;
    const step = (n: (r: AgentPerf) => number, v: (r: AgentPerf) => number) => ({
      n: sum(n),
      value: money ? Math.round(sum(v)) : null,
    });
    const funnel = {
      created: step((r) => r.sales.placed, (r) => r.sales.net + r.sales.returnedValue + r.sales.cancelledValue),
      shipped: step((r) => r.sales.shipped, (r) => r.sales.shippedValue),
      delivered: step((r) => r.sales.delivered, (r) => r.sales.deliveredValue),
      inTransit: step((r) => r.sales.inTransit, (r) => r.sales.inTransitValue),
      failedOut: step((r) => r.sales.failedOut, (r) => r.sales.failedOutValue),
      returnedBack: step((r) => r.sales.returnedBack, (r) => r.sales.returnedBackValue),
      cancelled: step((r) => r.sales.cancelled, (r) => r.sales.cancelledValue),
      notShipped: step((r) => r.sales.notShipped, (r) => r.sales.notShippedValue),
      net: step((r) => r.sales.kept, (r) => r.sales.net),
    };
    return {
      board,
      funnel,
      range: { from: from.toISOString(), to: to.toISOString() },
      month: this.monthOf(from, tz),
      shared: share,
      currency: team.currency,
      days: days.slice(-30),
      rows,
      totals,
    };
  }

  private blankPerf(u: { id: number; name: string; role: string }): AgentPerf {
    return {
      userId: u.id, name: u.name, role: u.role, status: 'active',
      sales: {
        placed: 0, kept: 0, net: 0, gross: 0, delivered: 0, deliveredValue: 0, pending: 0, pendingValue: 0,
        returned: 0, returnedValue: 0, cancelled: 0, cancelledValue: 0, shipped: 0, shippedValue: 0,
        inTransit: 0, inTransitValue: 0, notShipped: 0, notShippedValue: 0, failedOut: 0, failedOutValue: 0,
        returnedBack: 0, returnedBackValue: 0, carts: 0, byCurrency: {}, currency: null,
      },
      confirmed: 0,
      ops: { packed: 0, booked: 0, dispatched: 0, returnsReceived: 0, packErrors: 0 },
      chats: 0, replies: 0, medianRespSec: null,
    };
  }

  private median(xs: number[]): number | null {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
  }

  private async calendar(companyId: number, weeklyOffRaw: unknown) {
    const since = new Date(Date.now() - 120 * 86_400_000);
    const hol = await this.prisma.attendanceHoliday
      .findMany({ where: { company_id: companyId, date: { gte: since } }, select: { date: true } })
      .catch(() => [] as { date: Date }[]);
    return {
      weeklyOff: resolveWeeklyOff(weeklyOffRaw, [0]),
      holidays: new Set(hol.map((h) => h.date.toISOString().slice(0, 10))),
    };
  }

  /** Newest-first day list for streakOf: snapshot days + today's live activity. */
  private streakDays(
    snapDays: Map<string, boolean> | undefined,
    todaySeries: Map<string, DayStats> | undefined,
    cal: { weeklyOff: number[]; holidays: Set<string> },
    tz: string | null,
    board: Board,
  ) {
    const today = localParts(new Date(), tz).dateStr;
    const todayStats = todaySeries?.get(today);
    const todayActive = todayStats
      ? board === 'ops'
        ? todayStats.packed + todayStats.booked + todayStats.returnsReceived > 0
        : todayStats.kept + todayStats.confirmed + todayStats.returned > 0
      : false;
    const out: { date: string; work: boolean; active: boolean }[] = [];
    let d = today;
    for (let i = 0; i < 60; i++) {
      out.push({
        date: d,
        work: dayKind(d, cal) === 'work',
        active: i === 0 ? todayActive : snapDays?.get(d) ?? false,
      });
      d = addDays(d, -1);
    }
    return out;
  }

  /** Month-to-date rank as of yesterday's snapshot (rank movement arrows). */
  private async yesterdayRanks(companyId: number, board: Board, tz: string | null): Promise<Map<number, number>> {
    const y = addDays(localParts(new Date(), tz).dateStr, -1);
    const rows = await this.prisma.performanceDailySnapshot.findMany({
      where: { company_id: companyId, board, day: new Date(`${y}T00:00:00.000Z`) },
      select: { user_id: true, rank: true },
    });
    return new Map(rows.filter((r) => r.rank > 0).map((r) => [r.user_id, r.rank]));
  }

  /** Lifetime XP = sum of finished days' points. */
  async xpByUser(companyId: number, board: Board): Promise<Map<number, number>> {
    const rows = await this.prisma.performanceDailySnapshot.groupBy({
      by: ['user_id'],
      where: { company_id: companyId, board },
      _sum: { day_points: true },
    });
    return new Map(rows.map((r) => [r.user_id, r._sum.day_points ?? 0]));
  }

  /** Active flags for the last 60 finished days. */
  private async recentActivity(companyId: number, board: Board, tz: string | null) {
    const since = addDays(localParts(new Date(), tz).dateStr, -61);
    const rows = await this.prisma.performanceDailySnapshot.findMany({
      where: { company_id: companyId, board, day: { gte: new Date(`${since}T00:00:00.000Z`) } },
      select: { user_id: true, day: true, active: true },
    });
    const m = new Map<number, Map<string, boolean>>();
    for (const r of rows) {
      let u = m.get(r.user_id);
      if (!u) m.set(r.user_id, (u = new Map()));
      u.set(r.day.toISOString().slice(0, 10), r.active);
    }
    return m;
  }

  /** Commission so far for the tenant month that contains `from`. */
  private async commissionTotals(companyId: number, viewer: Viewer, tz: string | null, from: Date) {
    const month = this.monthOf(from, tz);
    const st = await this.commissions
      .statement(companyId, month, { userId: viewer.userId, role: viewer.role })
      .catch(() => null);
    if (!st) return null;
    return new Map(st.leaderboard.map((l) => [l.userId, l.total]));
  }

  // ── trend ─────────────────────────────────────────────────────────────
  async trend(viewer: Viewer, q: { from?: string; to?: string; metric?: string; board?: string }) {
    const board: Board = q.board === 'ops' ? 'ops' : 'sales';
    this.assertBoard(viewer, board);
    const metric = ['net', 'orders', 'confirmed', 'packed', 'booked', 'returns'].includes(q.metric ?? '') ? q.metric! : board === 'ops' ? 'packed' : 'net';
    const vis = (await this.game.getConfig(viewer.companyId)).visibility;
    if (metric === 'net' && !isPrivileged(viewer.role) && viewer.role !== 'agent') throw new ForbiddenException('Not available for your role');
    const { from, to } = this.range(q.from, q.to);
    const co = await this.company(viewer.companyId);
    const tz = co?.timezone ?? null;
    const [series, roster] = await Promise.all([
      this.perf.series(viewer.companyId, from, to, tz),
      this.prisma.user.findMany({
        where: { company_id: viewer.companyId, status: { not: 'suspended' } },
        select: { id: true, name: true, role: true, role_template: true, permission_overrides: true },
      }),
    ]);
    const days = this.days(from, to, tz);
    const ranked = roster.filter((u) => rankedUser(u) && (board === 'ops' ? boardOfUser(u) === 'ops' || series.has(u.id) : boardOfUser(u) === 'sales'));
    const lines = ranked.map((u) => {
      const values = days.map((d) => this.dayValue(series.get(u.id)?.get(d), board, metric));
      return { userId: u.id, name: u.name, values, total: values.reduce((a, b) => a + b, 0) };
    });
    const active = lines.filter((l) => l.total > 0);
    const avg = days.map((_, i) =>
      active.length ? Math.round((active.reduce((t, l) => t + l.values[i], 0) / active.length) * 100) / 100 : 0,
    );
    // Agents see only themselves against the team average unless the tenant shares sales.
    const seeAll = isPrivileged(viewer.role) || viewer.role === HR || metric !== 'net' || this.shares(viewer, board, vis).sales;
    const shown = seeAll
      ? [...active].sort((a, b) => b.total - a.total).slice(0, 5)
      : lines.filter((l) => l.userId === viewer.userId);
    return { metric, board, days, lines: shown, avg };
  }

  // ── reply-speed heatmap (owner/admin) ─────────────────────────────────
  async heatmap(viewer: Viewer, q: { from?: string; to?: string }) {
    if (!isPrivileged(viewer.role)) throw new ForbiddenException('Owners and admins only');
    const { from, to } = this.range(q.from, q.to);
    const co = await this.company(viewer.companyId);
    const tz = co?.timezone ?? null;
    const rows = await this.prisma.$queryRawUnsafe<Array<{ at: Date; gap: number }>>(
      `SELECT seq.created_at at, TIMESTAMPDIFF(SECOND, seq.prev_ts, seq.created_at) gap
         FROM (
           SELECT m.created_at, m.direction, m.user_id,
                  LAG(m.created_at) OVER w prev_ts, LAG(m.direction) OVER w prev_dir
             FROM messages m
            WHERE m.company_id = ? AND m.created_at >= ? AND m.created_at < ?
           WINDOW w AS (PARTITION BY m.conversation_id ORDER BY m.created_at, m.id)
         ) seq
        WHERE seq.direction = 'outbound' AND seq.user_id IS NOT NULL AND seq.prev_dir = 'inbound'
          AND seq.created_at >= ?
          AND TIMESTAMPDIFF(SECOND, seq.prev_ts, seq.created_at) BETWEEN 0 AND 21600
        LIMIT 60000`,
      viewer.companyId,
      new Date(from.getTime() - 6 * 3600_000),
      to,
      from,
    );
    const buckets = new Map<string, number[]>();
    for (const r of rows) {
      const lp = localParts(new Date(r.at), tz);
      const key = `${lp.weekday}:${Math.floor(lp.minutes / 60)}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      b.push(Number(r.gap));
    }
    const cells = [...buckets.entries()].map(([k, v]) => {
      const [dow, hour] = k.split(':').map(Number);
      return { dow, hour, medianSec: this.median(v), n: v.length };
    });
    return { cells };
  }

  // ── my performance ─────────────────────────────────────────────────────
  async me(viewer: Viewer, q: { from?: string; to?: string }) {
    const board = boardOf(viewer.role);
    const view = await this.teamFor(viewer, q, board);
    const mine = view.rows.find((r) => r.userId === viewer.userId) ?? null;
    const above = mine ? view.rows.filter((r) => r.points > mine.points).sort((a, b) => a.points - b.points)[0] ?? null : null;
    const tz = (await this.company(viewer.companyId))?.timezone ?? null;
    const month = view.month ?? this.monthOf(this.range(q.from, q.to).from, tz);
    const [achieved, xp, commission, targets] = await Promise.all([
      this.prisma.agentAchievement.findMany({
        where: { company_id: viewer.companyId, user_id: viewer.userId },
        select: { key: true, unlocked_at: true },
      }),
      this.xpByUser(viewer.companyId, board).then((m) => m.get(viewer.userId) ?? 0),
      // The month of the picked period (it used to be always the current month).
      this.commissions.mine(viewer.companyId, viewer, month).catch(() => null),
      this.game.targets(viewer).then((t) => t.items).catch(() => []),
    ]);
    const unlocked = new Map(achieved.map((a) => [a.key, a.unlocked_at]));
    return {
      board,
      currency: view.currency,
      me: mine,
      rankOf: view.rows.length,
      gapToNext: mine && above ? { name: above.name, points: above.points - mine.points } : null,
      // Closest colleague ahead on net sales (only when sales are shared).
      salesGap:
        mine && view.shared?.sales
          ? salesGap(
              { userId: mine.userId, net: 'net' in mine.sales ? mine.sales.net : null },
              view.rows.map((r) => ({ userId: r.userId, name: r.name, net: 'net' in r.sales ? r.sales.net : null })),
            )
          : null,
      commissionProjected: commission ? this.projector(commission.month, tz)(commission.total) : null,
      level: levelOf(xp + (mine?.points ?? 0)),
      achievements: ACHIEVEMENTS.filter((a) => a.board === 'any' || a.board === board).map((a) => ({
        key: a.key,
        name: a.name,
        hint: a.hint,
        unlockedAt: unlocked.get(a.key)?.toISOString() ?? null,
      })),
      leaderboard: view.rows.map((r) => ({
        userId: r.userId, name: r.name, rank: r.rank, points: r.points, level: r.level, streak: r.streak,
        kept: r.sales.kept, packed: r.ops.packed, me: r.userId === viewer.userId,
        net: 'net' in r.sales ? Math.round(r.sales.net) : null,
        delivered: r.sales.delivered,
        returnRate: r.returnRate,
        commission: r.commission,
        commissionProjected: r.commissionProjected,
      })),
      shared: view.shared,
      month,
      teamAvg: {
        kept: view.rows.length ? Math.round(view.rows.reduce((t, r) => t + (r.sales.kept ?? 0), 0) / view.rows.length) : 0,
        // Team rate on the same base: all returned ÷ all shipped.
        returnRate: view.totals.shipped ? view.totals.returned / view.totals.shipped : null,
        medianRespSec: view.totals.medianRespSec,
      },
      commission,
      targets,
    };
  }


  /** team() for a viewer's own board, bypassing the board role check. */
  private async teamFor(viewer: Viewer, q: { from?: string; to?: string }, board: Board) {
    // Locked to the viewer's own board, so the role gate is satisfied by construction.
    const asViewer = OPS_ROLES.has(viewer.role) || viewer.role === 'agent' || isPrivileged(viewer.role) || viewer.role === HR
      ? viewer
      : { ...viewer, role: 'agent' };
    return this.team(asViewer, { ...q, board });
  }

  // ── agent profile drill-down ───────────────────────────────────────────
  async agent(viewer: Viewer, userId: number, q: { from?: string; to?: string }) {
    const target = await this.prisma.user.findFirst({
      where: { id: userId, company_id: viewer.companyId, role: { not: 'super_admin' as never } },
      select: { id: true, name: true, role: true, status: true, created_at: true },
    });
    if (!target) throw new NotFoundException('Team member not found');
    const self = viewer.userId === userId;
    const board = boardOf(target.role);
    if (!self && !isPrivileged(viewer.role) && !(viewer.role === HR && board === 'ops'))
      throw new ForbiddenException('You can only open your own profile');
    const { from, to } = this.range(q.from, q.to);
    const co = await this.company(viewer.companyId);
    const tz = co?.timezone ?? null;

    const [view, series, credits, notes, achieved, activity] = await Promise.all([
      this.team(isPrivileged(viewer.role) || viewer.role === HR ? viewer : { ...viewer, role: board === 'ops' ? 'fulfillment' : 'agent' }, {
        from: from.toISOString(), to: to.toISOString(), board,
      }),
      this.perf.series(viewer.companyId, from, to, tz),
      this.prisma.orderAttribution.findMany({
        where: { company_id: viewer.companyId, user_id: userId, kind: 'created', at: { gte: new Date(from.getTime() - 36 * 3600_000), lt: to } },
        select: { order_gid: true, order_name: true, at: true, value: true, source: true },
        orderBy: { at: 'desc' },
        take: 2000,
      }),
      this.prisma.performanceNote.findMany({
        where: { company_id: viewer.companyId, user_id: userId },
        orderBy: { created_at: 'desc' },
        take: 20,
      }),
      this.prisma.agentAchievement.findMany({
        where: { company_id: viewer.companyId, user_id: userId },
        select: { key: true, unlocked_at: true },
      }),
      this.prisma.orderAttribution.findMany({
        where: { company_id: viewer.companyId, user_id: userId, at: { gte: from, lt: to } },
        select: { kind: true, order_name: true, at: true },
        orderBy: { at: 'desc' },
        take: 30,
      }),
    ]);
    const row = view.rows.find((r) => r.userId === userId) ?? null;
    const money = this.canSeeMoney(viewer, userId, board);
    const facts = await this.perf.orderFacts(viewer.companyId, credits.map((c) => c.order_gid));

    const cities = new Map<string, { orders: number; shipped: number; returned: number; delivered: number }>();
    const reasons = new Map<string, number>();
    const orders: Array<Record<string, unknown>> = [];
    for (const c of credits) {
      const f = facts.get(c.order_gid);
      const placedAt = f?.placedAt ?? c.at;
      if (placedAt < from || placedAt >= to) continue;
      if (f && f.net != null && f.net <= 0) continue; // PR / free orders aren't sales
      const status = f?.returned ? 'returned' : f?.cancelled ? 'cancelled' : f?.delivered ? 'delivered' : f?.shipped ? 'in_transit' : 'not_shipped';
      const city = (f?.city ?? '').trim() || 'Unknown';
      const ck = city.replace(/\s+/g, ' ').toLowerCase();
      const cur = cities.get(ck) ?? { orders: 0, shipped: 0, returned: 0, delivered: 0 };
      cur.orders += 1;
      if (f?.shipped || f?.delivered || f?.returned) cur.shipped += 1;
      if (status === 'returned') {
        cur.returned += 1;
        const reason = this.reasonLabel(f?.returnReason ?? null);
        reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
      }
      if (status === 'delivered') cur.delivered += 1;
      cities.set(ck, cur);
      if (orders.length < 25) {
        orders.push({
          orderName: f?.orderName ?? c.order_name,
          customer: f?.customerName ?? null,
          city: f?.city ?? null,
          net: money ? f?.net ?? (c.value != null ? Number(c.value) : null) : null,
          status,
          placedAt: placedAt.toISOString(),
        });
      }
    }
    const days = this.days(from, to, tz);
    const us = series.get(userId);
    const unlocked = new Map(achieved.map((a) => [a.key, a.unlocked_at]));
    return {
      user: { id: target.id, name: target.name, role: target.role, status: target.status, joinedAt: target.created_at.toISOString() },
      board,
      currency: view.currency,
      moneyHidden: !money,
      row,
      month: view.month,
      rankOf: view.rows.length,
      teamTotals: view.totals,
      days,
      daily: days.map((d) => ({
        day: d,
        net: money ? Math.round(us?.get(d)?.net ?? 0) : null,
        kept: us?.get(d)?.kept ?? 0,
        shipped: us?.get(d)?.shipped ?? 0,
        returned: us?.get(d)?.returned ?? 0,
        packed: us?.get(d)?.packed ?? 0,
      })),
      cities: [...cities.entries()]
        // ALL cities, so the Returned column adds up to the profile total;
        // rate = returned ÷ shipped (the one rule).
        .map(([k, v]) => ({ city: k.replace(/\b\w/g, (m) => m.toUpperCase()), ...v, rate: v.shipped ? v.returned / v.shipped : null }))
        .sort((a, b) => b.orders - a.orders || b.returned - a.returned),
      reasons: [...reasons.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n),
      orders,
      activity: activity.map((a) => ({ kind: a.kind, orderName: a.order_name, at: a.at.toISOString() })),
      notes: notes.map((n) => ({ id: n.id, body: n.body, authorId: n.author_id, at: n.created_at.toISOString() })),
      achievements: ACHIEVEMENTS.filter((a) => a.board === 'any' || a.board === board).map((a) => ({
        key: a.key, name: a.name, hint: a.hint, unlockedAt: unlocked.get(a.key)?.toISOString() ?? null,
      })),
    };
  }

  /** Group courier return wording into a few readable reasons. */
  reasonLabel(raw: string | null): string {
    const s = (raw ?? '').toLowerCase();
    if (!s) return 'No reason given';
    if (/not (available|at home|reachable|responding)|unavailable|no answer|not picking|phone off|switched off/.test(s)) return 'Customer not available';
    if (/refus|reject|denied|not accept/.test(s)) return 'Refused at door';
    if (/address|incomplete|wrong|not found|untraceable|location/.test(s)) return 'Address problem';
    if (/cancel|changed (his|her|their)? ?mind|don.?t want|not interested/.test(s)) return 'Changed mind';
    if (/money|cash|amount|price|cod/.test(s)) return 'Cash / price issue';
    return 'Other';
  }

  // ── notes ─────────────────────────────────────────────────────────────
  async addNote(viewer: Viewer, userId: number, body: string) {
    if (!isPrivileged(viewer.role)) throw new ForbiddenException('Owners and admins only');
    const text = (body ?? '').trim().slice(0, 2000);
    if (!text) throw new BadRequestException('Write a note first');
    const u = await this.prisma.user.findFirst({ where: { id: userId, company_id: viewer.companyId }, select: { id: true } });
    if (!u) throw new NotFoundException('Team member not found');
    const n = await this.prisma.performanceNote.create({
      data: { company_id: viewer.companyId, user_id: userId, author_id: viewer.userId, body: text },
    });
    return { id: n.id, body: n.body, authorId: n.author_id, at: n.created_at.toISOString() };
  }

  async deleteNote(viewer: Viewer, id: number) {
    if (!isPrivileged(viewer.role)) throw new ForbiddenException('Owners and admins only');
    await this.prisma.performanceNote.deleteMany({ where: { id, company_id: viewer.companyId } });
    return { ok: true };
  }

  // ── live feed (initial list; new events arrive over the socket) ────────
  async feed(viewer: Viewer) {
    const since = new Date(Date.now() - 2 * 86_400_000);
    const [rows, ach, users] = await Promise.all([
      this.prisma.orderAttribution.findMany({
        where: { company_id: viewer.companyId, kind: { in: ['created', 'confirmed', 'packed'] }, at: { gte: since } },
        select: { kind: true, user_id: true, order_name: true, at: true, source: true },
        orderBy: { at: 'desc' },
        take: 20,
      }),
      this.prisma.agentAchievement.findMany({
        where: { company_id: viewer.companyId, unlocked_at: { gte: since } },
        select: { user_id: true, key: true, unlocked_at: true },
        orderBy: { unlocked_at: 'desc' },
        take: 10,
      }),
      this.prisma.user.findMany({ where: { company_id: viewer.companyId }, select: { id: true, name: true } }),
    ]);
    const name = new Map(users.map((u) => [u.id, u.name]));
    const achName = new Map(ACHIEVEMENTS.map((a) => [a.key, a.name]));
    const items = [
      ...rows.map((r) => ({
        kind: r.kind === 'created' && r.source === 'abandoned_cart' ? 'cart' : r.kind,
        userId: r.user_id,
        name: name.get(r.user_id) ?? 'Teammate',
        orderName: r.order_name,
        achievement: null as string | null,
        at: r.at.toISOString(),
      })),
      ...ach.map((a) => ({
        kind: 'achievement',
        userId: a.user_id,
        name: name.get(a.user_id) ?? 'Teammate',
        orderName: null,
        achievement: achName.get(a.key) ?? a.key,
        at: a.unlocked_at.toISOString(),
      })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1));
    return items.slice(0, 20);
  }

  /**
   * The latest "yesterday's stars" shout-out (posted by the worker each
   * morning), shown on the hub for 2 days. Amounts only for viewers allowed
   * to see colleagues' sales.
   */
  async shoutout(viewer: Viewer) {
    const row = await this.prisma.performanceInsight.findFirst({
      where: { company_id: viewer.companyId, user_id: -1 },
      orderBy: { week: 'desc' },
    });
    if (!row) return null;
    const tz = (await this.company(viewer.companyId))?.timezone ?? null;
    const today = localParts(new Date(), tz).dateStr;
    if (row.week < addDays(today, -2)) return null;
    const d = row.data as {
      day: string;
      currency: string | null;
      sales: { userId: number; name: string; orders: number; net: number } | null;
      ops: { userId: number; name: string; packed: number } | null;
    };
    const vis = (await this.game.getConfig(viewer.companyId)).visibility;
    const money = isPrivileged(viewer.role) || (viewer.role === 'agent' && vis.shareSales) || d.sales?.userId === viewer.userId;
    return {
      day: d.day,
      currency: d.currency,
      sales: d.sales ? { ...d.sales, net: money ? d.sales.net : null } : null,
      ops: d.ops,
    };
  }

  /** Tenant-local [from,to) instants for one finished day. */
  dayBounds(day: string, tz: string | null) {
    return { from: localTimeToInstant(day, '00:00', tz), to: localTimeToInstant(addDays(day, 1), '00:00', tz) };
  }
}
