import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { boardOfUser, rankedUser } from '../../common/auth/access';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../common/services/cache.service';
import {
  BadgeDef,
  BadgeMetric,
  DEFAULT_GAME_CONFIG,
  GAME_METRICS,
  GameConfig,
  GameMetric,
  PointsConfig,
  SpeedConfig,
} from './gamification.constants';
import { CreateContestDto, UpdateContestDto } from './dtos/contest.dto';
import { SetTargetDto, TARGET_PERIODS, TargetPeriod } from './dtos/target.dto';
import { UpdateGameConfigDto } from './dtos/config.dto';
import { isPrivileged as isPrivilegedRole } from '../../common/auth/roles';
import { AgentPerformanceService } from '../../common/services/agent-performance.service';
import {
  DEFAULT_OPS_POINTS,
  MIN_REPLIES_FOR_SPEED,
  MetricRow,
  TargetRowIn,
  conversionOf,
  goalMet,
  isMetricKey,
  metricDef,
  opsPoints,
  paceOf,
  rankStandings,
  resolveTargets,
  salesPoints,
  teamValue,
} from '../performance/performance-math';
import { addDays, dayKind, localParts, localTimeToInstant, resolveWeeklyOff, weekdayOf } from '../attendance/schedule';

type Audience = 'sales' | 'ops' | 'users';
/** Warehouse roles compete on the ops board; everyone else on sales. */
const boardOfRole = (role: string): 'sales' | 'ops' => (role === 'fulfillment' || role === 'member' ? 'ops' : 'sales');

const CONFIG_TTL_SEC = 300;
const BOARD_TTL_SEC = 60;
/** Roles that run the team, not compete in it. */
const NOT_RANKED_ROLES = new Set(['owner', 'admin', 'super_admin']);

type Actor = { userId: number; companyId: number; role: string };

interface EnrichedAgent {
  userId: number;
  name: string;
  sent: number;
  orders: number;
  orderValue: number;
  currency: string | null;
  chats: number;
  medianRespSec: number | null;
  conversionRate: number;
  cartsRecovered: number;
  points: number;
}

function num(v: unknown, fallback = 0): number {
  const x = typeof v === 'bigint' ? Number(v) : Number(v);
  return Number.isFinite(x) ? x : fallback;
}

/** Standard competition ranking (ties share a rank; next rank skips). */
function rankOf(
  values: { userId: number; value: number }[],
  higherBetter: boolean,
): Map<number, number> {
  const sorted = [...values].sort((a, b) =>
    higherBetter ? b.value - a.value : a.value - b.value,
  );
  const map = new Map<number, number>();
  let rank = 0;
  let prev: number | undefined;
  let count = 0;
  for (const v of sorted) {
    count++;
    if (prev === undefined || v.value !== prev) {
      rank = count;
      prev = v.value;
    }
    map.set(v.userId, rank);
  }
  return map;
}

@Injectable()
export class GamificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly perf: AgentPerformanceService,
  ) {}

  // ---------------------------------------------------------------------------
  // Config (admin-configurable point weights + badges)
  // ---------------------------------------------------------------------------
  private configKey(companyId: number) {
    return `gamification:config:${companyId}`;
  }

  async getConfig(companyId: number): Promise<GameConfig> {
    const hit = this.cache.get<GameConfig>(this.configKey(companyId));
    if (hit) return hit;
    const rows = await this.prisma.$queryRawUnsafe<{ config: unknown }[]>(
      `SELECT config FROM gamification_settings WHERE company_id = ? LIMIT 1`,
      companyId,
    );
    const parsed = this.parseConfig(rows[0]?.config);
    this.cache.set(this.configKey(companyId), parsed, CONFIG_TTL_SEC);
    return parsed;
  }

  private parseConfig(stored: unknown): GameConfig {
    let obj: Record<string, unknown> = {};
    try {
      if (typeof stored === 'string') obj = JSON.parse(stored);
      else if (stored && typeof stored === 'object')
        obj = stored as Record<string, unknown>;
    } catch {
      obj = {};
    }
    const badges = Array.isArray(obj.badges)
      ? this.sanitizeBadges(obj.badges as Array<Record<string, unknown>>)
      : [];
    return {
      points: this.sanitizePoints({
        ...DEFAULT_GAME_CONFIG.points,
        ...((obj.points as object) ?? {}),
      }),
      speed: this.sanitizeSpeed({
        ...DEFAULT_GAME_CONFIG.speed,
        ...((obj.speed as object) ?? {}),
      }),
      badges: badges.length ? badges : DEFAULT_GAME_CONFIG.badges,
      visibility: this.sanitizeVisibility({
        ...DEFAULT_GAME_CONFIG.visibility,
        ...((obj.visibility as object) ?? {}),
      }),
    };
  }

  private sanitizeVisibility(v: Record<string, unknown>): GameConfig['visibility'] {
    const d = DEFAULT_GAME_CONFIG.visibility;
    const b = (x: unknown, fb: boolean) => (typeof x === 'boolean' ? x : fb);
    return { shareSales: b(v.shareSales, d.shareSales), shareCommission: b(v.shareCommission, d.shareCommission) };
  }

  private sanitizePoints(p: Record<string, unknown>): PointsConfig {
    const nn = (v: unknown, d: number) => {
      const x = Number(v);
      return Number.isFinite(x) && x >= 0 ? x : d;
    };
    const d = DEFAULT_GAME_CONFIG.points;
    return {
      perOrder: nn(p.perOrder, d.perOrder),
      perRevenue1000: nn(p.perRevenue1000, d.perRevenue1000),
      perChat: nn(p.perChat, d.perChat),
      perCartRecovered: nn(p.perCartRecovered, d.perCartRecovered),
      conversionBonusMax: nn(p.conversionBonusMax, d.conversionBonusMax),
      speedBonusMax: nn(p.speedBonusMax, d.speedBonusMax),
    };
  }

  private sanitizeSpeed(s: Record<string, unknown>): SpeedConfig {
    const d = DEFAULT_GAME_CONFIG.speed;
    let fastSec = Number(s.fastSec);
    let slowSec = Number(s.slowSec);
    if (!Number.isFinite(fastSec) || fastSec < 0) fastSec = d.fastSec;
    if (!Number.isFinite(slowSec) || slowSec <= fastSec) slowSec = Math.max(fastSec + 1, d.slowSec);
    return { fastSec, slowSec };
  }

  private sanitizeBadges(raw: Array<Record<string, unknown>>): BadgeDef[] {
    const metrics: BadgeMetric[] = [...GAME_METRICS, 'medianRespSec'];
    const ops: BadgeDef['op'][] = ['<=', '>=', '==', '<', '>'];
    const out: BadgeDef[] = [];
    for (const b of raw) {
      const id = String(b.id ?? '').slice(0, 40);
      const label = String(b.label ?? '').slice(0, 60);
      const type = b.type === 'rank' ? 'rank' : 'metric';
      const metric = metrics.includes(b.metric as BadgeMetric)
        ? (b.metric as BadgeMetric)
        : null;
      const op = ops.includes(b.op as BadgeDef['op'])
        ? (b.op as BadgeDef['op'])
        : null;
      const threshold = Number(b.threshold);
      if (!id || !label || !metric || !op || !Number.isFinite(threshold)) continue;
      out.push({ id, label, type, metric, op, threshold });
    }
    return out;
  }

  async updateConfig(companyId: number, dto: UpdateGameConfigDto): Promise<GameConfig> {
    const current = await this.getConfig(companyId);
    const next: GameConfig = {
      points: this.sanitizePoints({ ...current.points, ...(dto.points ?? {}) }),
      speed: this.sanitizeSpeed({ ...current.speed, ...(dto.speed ?? {}) }),
      badges: dto.badges
        ? this.sanitizeBadges(dto.badges).length
          ? this.sanitizeBadges(dto.badges)
          : current.badges
        : current.badges,
      visibility: this.sanitizeVisibility({ ...current.visibility, ...(dto.visibility ?? {}) }),
    };
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO gamification_settings (company_id, config, updated_at)
       VALUES (?, ?, NOW())
       ON DUPLICATE KEY UPDATE config = VALUES(config), updated_at = NOW()`,
      companyId,
      JSON.stringify(next),
    );
    this.cache.del(this.configKey(companyId));
    return next;
  }

  // ---------------------------------------------------------------------------
  // Leaderboard
  // ---------------------------------------------------------------------------
  /** Active, rankable members (not owner/admin, not suspended). */
  private async rankableUserIds(companyId: number): Promise<Set<number>> {
    const users = await this.prisma.user.findMany({
      where: { company_id: companyId, status: { not: 'suspended' } },
      select: { id: true, role: true, role_template: true, permission_overrides: true },
    });
    return new Set(users.filter((u) => rankedUser(u)).map((u) => u.id));
  }

  /**
   * Sales-board agents for a window, from the shared engine (one ledger — the
   * same numbers as commissions and every report). `orders` = kept orders the
   * agent created, `orderValue` = their net sales.
   */
  private async enrich(companyId: number, from: Date, to: Date, config: GameConfig) {
    const [team, rankable] = await Promise.all([
      this.perf.team(companyId, from, to, { withChats: true }),
      this.rankableUserIds(companyId),
    ]);
    const pc = {
      ...config.points,
      fastSec: config.speed.fastSec,
      slowSec: config.speed.slowSec,
    };
    return team.rows
      .filter((r) => rankable.has(r.userId) && (r.replies > 0 || r.sales.placed > 0))
      .map<EnrichedAgent>((r) => ({
        userId: r.userId,
        name: r.name,
        sent: r.replies,
        orders: r.sales.kept,
        orderValue: r.sales.net,
        currency: r.sales.currency ?? team.currency,
        chats: r.chats,
        medianRespSec: r.medianRespSec,
        conversionRate: conversionOf(r.sales.kept, r.chats),
        cartsRecovered: r.sales.carts,
        points: salesPoints(
          {
            kept: r.sales.kept,
            carts: r.sales.carts,
            net: r.sales.net,
            chats: r.chats,
            replies: r.replies,
            medianRespSec: r.medianRespSec,
          },
          pc,
        ),
      }));
  }

  private metricValue(e: EnrichedAgent, metric: BadgeMetric): number | null {
    switch (metric) {
      case 'orders':
        return e.orders;
      case 'revenue':
        return e.orderValue;
      case 'chats':
        return e.chats;
      case 'conversion':
        return e.conversionRate;
      case 'carts':
        return e.cartsRecovered;
      case 'points':
        return e.points;
      case 'medianRespSec':
        // Too few replies → no speed claim (no "Speed Demon" for one reply).
        return e.sent >= MIN_REPLIES_FOR_SPEED ? e.medianRespSec : null;
      default:
        return null;
    }
  }

  private buildRankMaps(agents: EnrichedAgent[]): Record<BadgeMetric, Map<number, number>> {
    const v = (metric: BadgeMetric, fallback: number) =>
      agents.map((a) => ({
        userId: a.userId,
        value: this.metricValue(a, metric) ?? fallback,
      }));
    return {
      orders: rankOf(v('orders', 0), true),
      revenue: rankOf(v('revenue', 0), true),
      chats: rankOf(v('chats', 0), true),
      conversion: rankOf(v('conversion', 0), true),
      carts: rankOf(v('carts', 0), true),
      // Rank on the points people SEE (rounded), so equal shown points = equal rank.
      points: rankOf(agents.map((x) => ({ userId: x.userId, value: Math.round(x.points) })), true),
      // Lower response time is better; agents with no measured reply rank last.
      medianRespSec: rankOf(v('medianRespSec', Number.MAX_SAFE_INTEGER), false),
    };
  }

  private compare(a: number, op: BadgeDef['op'], b: number): boolean {
    switch (op) {
      case '<=':
        return a <= b;
      case '>=':
        return a >= b;
      case '==':
        return a === b;
      case '<':
        return a < b;
      case '>':
        return a > b;
      default:
        return false;
    }
  }

  private badgesFor(
    e: EnrichedAgent,
    rankMaps: Record<BadgeMetric, Map<number, number>>,
    config: GameConfig,
  ): Array<{ id: string; label: string }> {
    const out: Array<{ id: string; label: string }> = [];
    for (const badge of config.badges) {
      let value: number | null | undefined;
      if (badge.type === 'rank') {
        // A rank badge needs a real result: with nobody having orders yet,
        // everyone tied at rank 1 and the whole team got "Top Seller".
        const raw = this.metricValue(e, badge.metric);
        if (raw == null || (badge.metric !== 'medianRespSec' && raw <= 0)) continue;
        value = rankMaps[badge.metric]?.get(e.userId);
      } else value = this.metricValue(e, badge.metric);
      if (value == null) continue;
      if (this.compare(value, badge.op, badge.threshold))
        out.push({ id: badge.id, label: badge.label });
    }
    return out;
  }

  async leaderboard(companyId: number, from: Date, to: Date) {
    const key = `gamification:board:${companyId}:${from.getTime()}:${to.getTime()}`;
    const hit = this.cache.get<Awaited<ReturnType<GamificationService['buildLeaderboard']>>>(key);
    if (hit) return hit;
    const out = await this.buildLeaderboard(companyId, from, to);
    this.cache.set(key, out, BOARD_TTL_SEC);
    return out;
  }

  private async buildLeaderboard(companyId: number, from: Date, to: Date) {
    const config = await this.getConfig(companyId);
    const enriched = await this.enrich(companyId, from, to, config);
    const rankMaps = this.buildRankMaps(enriched);
    const rows = enriched
      .map((e) => ({
        userId: e.userId,
        name: e.name,
        rank: rankMaps.points.get(e.userId) ?? 0,
        points: Math.round(e.points),
        orders: e.orders,
        orderValue: Math.round(e.orderValue * 100) / 100,
        currency: e.currency,
        chats: e.chats,
        medianRespSec: e.medianRespSec,
        conversionRate: Math.round(e.conversionRate * 1000) / 1000,
        cartsRecovered: e.cartsRecovered,
        badges: this.badgesFor(e, rankMaps, config),
      }))
      .sort(
        (a, b) =>
          a.rank - b.rank || b.orders - a.orders || a.name.localeCompare(b.name),
      );
    const currency = rows.find((r) => r.currency)?.currency ?? null;
    return { rows, currency };
  }

  // ---------------------------------------------------------------------------
  // Shared: who is on which board + their metric rows (one engine)
  // ---------------------------------------------------------------------------
  private async tz(companyId: number): Promise<string | null> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
    return c?.timezone ?? null;
  }

  /** Active, rankable members with their board. */
  private async members(companyId: number) {
    const users = await this.prisma.user.findMany({
      where: { company_id: companyId, status: { not: 'suspended' }, role: { not: 'super_admin' as never } },
      select: { id: true, name: true, role: true, role_template: true, permission_overrides: true },
    });
    return users
      .filter((u) => rankedUser(u))
      .map((u) => ({ id: u.id, name: u.name, role: u.role, board: boardOfUser(u) }));
  }

  /** Metric rows (+ points) for everyone in [from, to). Cached 60 s by the engine. */
  private async metricRows(companyId: number, from: Date, to: Date): Promise<Map<number, MetricRow>> {
    const [team, cfg, members] = await Promise.all([
      this.perf.team(companyId, from, to, { withChats: true }),
      this.getConfig(companyId),
      this.members(companyId),
    ]);
    const pc = { ...cfg.points, fastSec: cfg.speed.fastSec, slowSec: cfg.speed.slowSec };
    const boardOf = new Map(members.map((m) => [m.id, m.board]));
    const out = new Map<number, MetricRow>();
    for (const r of team.rows) {
      const board = boardOf.get(r.userId) ?? 'sales';
      out.set(r.userId, {
        sales: r.sales,
        confirmed: r.confirmed,
        ops: r.ops,
        chats: r.chats,
        replies: r.replies,
        medianRespSec: r.medianRespSec,
        points: Math.round(
          board === 'ops'
            ? opsPoints(r.ops, DEFAULT_OPS_POINTS)
            : salesPoints({ kept: r.sales.kept, carts: r.sales.carts, net: r.sales.net, chats: r.chats, replies: r.replies, medianRespSec: r.medianRespSec }, pc),
        ),
      });
    }
    return out;
  }

  private emptyRow(): MetricRow {
    return {
      sales: { kept: 0, net: 0, delivered: 0, deliveredValue: 0, returned: 0, shipped: 0, carts: 0 },
      confirmed: 0,
      ops: { packed: 0, booked: 0, dispatched: 0, returnsReceived: 0, packErrors: 0 },
      chats: 0,
      replies: 0,
      medianRespSec: null,
      points: 0,
    };
  }

  /** Can this viewer see a contest / target of this audience? */
  private canSee(actor: Actor, audience: Audience, userIds: number[]): boolean {
    if (isPrivilegedRole(actor.role)) return true;
    if (actor.role === 'hr_manager') return audience === 'ops' || audience === 'users';
    if (audience === 'users') return userIds.includes(actor.userId);
    return audience === boardOfRole(actor.role);
  }

  /** Owner/admin anything; HR only the warehouse team. */
  private assertCanManage(actor: Actor, audience: Audience, metricBoard: 'sales' | 'ops') {
    if (isPrivilegedRole(actor.role)) return;
    if (actor.role === 'hr_manager' && audience !== 'sales' && metricBoard === 'ops') return;
    throw new ForbiddenException('Only owners and admins can do that');
  }

  // ---------------------------------------------------------------------------
  // Periods (tenant clock)
  // ---------------------------------------------------------------------------
  /** Window `offset` periods back (0 = current). `end` is the period's end. */
  periodWindow(period: TargetPeriod, tz: string | null, offset = 0): { from: Date; end: Date; key: string; days: string[] } {
    const today = localParts(new Date(), tz).dateStr;
    let first: string;
    let next: string;
    let key: string;
    if (period === 'daily') {
      first = addDays(today, -offset);
      next = addDays(first, 1);
      key = first;
    } else if (period === 'weekly') {
      const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
      first = addDays(monday, -7 * offset);
      next = addDays(first, 7);
      key = `W${first}`;
    } else {
      const [y, m] = today.slice(0, 7).split('-').map(Number);
      const base = y * 12 + (m - 1) - offset;
      const fy = Math.floor(base / 12);
      const fm = (base % 12) + 1;
      first = `${fy}-${String(fm).padStart(2, '0')}-01`;
      const nb = base + 1;
      next = `${Math.floor(nb / 12)}-${String((nb % 12) + 1).padStart(2, '0')}-01`;
      key = first.slice(0, 7);
    }
    const days: string[] = [];
    for (let d = first; d < next; d = addDays(d, 1)) days.push(d);
    return { from: localTimeToInstant(first, '00:00', tz), end: localTimeToInstant(next, '00:00', tz), key, days };
  }

  /**
   * Share of the period's WORK time already gone + work days left. Work days
   * come from the attendance calendar (weekly off + holidays); within a day
   * the working window is taken as 09:00–18:00.
   */
  private elapsedWork(days: string[], tz: string | null, cal: { weeklyOff: number[]; holidays: Set<string> }) {
    const now = localParts(new Date(), tz);
    const work = days.filter((d) => dayKind(d, cal) === 'work');
    if (!work.length) return { elapsed: 1, left: 0 };
    let done = 0;
    let left = 0;
    for (const d of work) {
      if (d < now.dateStr) done += 1;
      else if (d === now.dateStr) {
        const f = Math.max(0, Math.min(1, (now.minutes - 9 * 60) / (9 * 60)));
        done += f;
        if (f < 1) left += 1;
      } else left += 1;
    }
    return { elapsed: done / work.length, left };
  }

  private async calendar(companyId: number) {
    const [co, hol] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: companyId }, select: { attendance_weekly_off: true } }),
      this.prisma.attendanceHoliday
        .findMany({ where: { company_id: companyId, date: { gte: new Date(Date.now() - 400 * 86_400_000) } }, select: { date: true } })
        .catch(() => [] as { date: Date }[]),
    ]);
    return {
      weeklyOff: resolveWeeklyOff(co?.attendance_weekly_off, [0]),
      holidays: new Set(hol.map((h) => h.date.toISOString().slice(0, 10))),
    };
  }

  // ---------------------------------------------------------------------------
  // Contests
  // ---------------------------------------------------------------------------
  private contestStatus(startsAt: Date, endsAt: Date, now = new Date()): string {
    if (now < startsAt) return 'scheduled';
    if (now > endsAt) return 'ended';
    return 'active';
  }

  private parseJson<T>(v: unknown, fb: T): T {
    if (v == null) return fb;
    if (typeof v === 'string') {
      try {
        return JSON.parse(v) as T;
      } catch {
        return fb;
      }
    }
    return v as T;
  }

  /** Live standings for one contest definition. */
  private async standingsFor(
    companyId: number,
    c: { metric: string; audience: Audience; userIds: number[]; mode: string; startsAt: Date; endsAt: Date; minValue: number | null; targetValue: number | null },
  ) {
    const def = metricDef(c.metric);
    const end = c.endsAt < new Date() ? c.endsAt : new Date();
    const [rows, members] = await Promise.all([this.metricRows(companyId, c.startsAt, end), this.members(companyId)]);
    const people = members.filter((m) =>
      c.audience === 'users' ? c.userIds.includes(m.id) : m.board === c.audience,
    );
    const list = people.map((m) => {
      const row = rows.get(m.id) ?? this.emptyRow();
      let value = def.value(row);
      if (value != null && c.minValue != null && !def.lowerIsBetter && value < c.minValue) value = null;
      return { userId: m.id, name: m.name, value: value == null ? null : Math.round(value * 1000) / 1000, row };
    });
    const ranked = rankStandings(list, def.lowerIsBetter).map(({ row: _row, ...x }) => x);
    let team: { value: number | null; goalMet: boolean; top: { userId: number; name: string; value: number }[] } | null = null;
    if (c.mode === 'team_goal') {
      const tv = teamValue(def, list.map((l) => l.row));
      team = {
        value: tv == null ? null : Math.round(tv * 1000) / 1000,
        goalMet: goalMet(def, tv, c.targetValue),
        top: list
          .filter((l) => l.value != null && !def.lowerIsBetter)
          .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
          .slice(0, 3)
          .map((l) => ({ userId: l.userId, name: l.name, value: l.value! })),
      };
    }
    return { def, standings: ranked, team };
  }

  async contests(actor: Actor) {
    const companyId = actor.companyId;
    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        id: number; name: string; description: string | null; metric: string; target_value: unknown; prize: string | null;
        starts_at: Date; ends_at: Date; audience: string | null; user_ids: unknown; mode: string | null; prizes: unknown; min_value: unknown;
      }>
    >(
      `SELECT id, name, description, metric, target_value, prize, starts_at, ends_at,
              audience, user_ids, mode, prizes, min_value
         FROM agent_contests
        WHERE company_id = ?
        ORDER BY ends_at DESC, id DESC
        LIMIT 100`,
      companyId,
    );
    if (!rows.length) return [];
    const frozenRows = await this.prisma.agentContestResult.findMany({
      where: { company_id: companyId, contest_id: { in: rows.map((r) => Number(r.id)) } },
      select: { contest_id: true, standings: true },
    });
    const frozenById = new Map(frozenRows.map((f) => [f.contest_id, f.standings]));
    const priv = isPrivilegedRole(actor.role);

    const out = [];
    for (const r of rows) {
      const audience = (['sales', 'ops', 'users'].includes(r.audience ?? '') ? r.audience : 'sales') as Audience;
      const userIds = this.parseJson<number[]>(r.user_ids, []).map(Number);
      if (!this.canSee(actor, audience, userIds)) continue;
      const startsAt = new Date(r.starts_at);
      const endsAt = new Date(r.ends_at);
      const status = this.contestStatus(startsAt, endsAt);
      const mode = r.mode === 'team_goal' ? 'team_goal' : 'ranked';
      const def = metricDef(r.metric);
      const targetValue = r.target_value == null ? null : num(r.target_value);
      const minValue = r.min_value == null ? null : num(r.min_value);

      let standings: Array<{ userId: number; name: string; value: number | null; place: number | null }> = [];
      let team: { value: number | null; goalMet: boolean; top: { userId: number; name: string; value: number }[] } | null = null;
      const frozen = status === 'ended' ? frozenById.get(Number(r.id)) : undefined;
      if (frozen) {
        // v2 result = {standings, team}; v1 = a bare standings array.
        const f = frozen as unknown;
        if (Array.isArray(f)) {
          standings = rankStandings(
            (f as Array<{ userId: number; name: string; value: number }>).map((x) => ({ ...x })),
            def.lowerIsBetter,
          );
        } else {
          const o = f as { standings?: typeof standings; team?: typeof team };
          standings = o.standings ?? [];
          team = o.team ?? null;
        }
      } else if (status !== 'scheduled') {
        const s = await this.standingsFor(companyId, { metric: r.metric, audience, userIds, mode, startsAt, endsAt, minValue, targetValue });
        standings = s.standings;
        team = s.team;
      }

      // Agents never see a colleague's money (owner rule 2026-12-01).
      const hideMoney = def.unit === 'money' && !priv && actor.role !== 'hr_manager';
      const shown = <T extends { userId: number; value: number | null }>(x: T): T =>
        hideMoney && x.userId !== actor.userId ? { ...x, value: null } : x;
      const mine = standings.find((s) => s.userId === actor.userId) ?? null;
      const prizes = this.parseJson<Array<{ place: number; text: string }>>(r.prizes, []).filter((p) => p && p.text);
      const legacyPrize = r.prize?.trim() ? r.prize.trim() : null;

      // Pace: projected final value at the current rate (counts/money only).
      const elapsedMs = Math.max(1, Math.min(Date.now(), endsAt.getTime()) - startsAt.getTime());
      const totalMs = Math.max(1, endsAt.getTime() - startsAt.getTime());
      const project = (v: number | null) =>
        status === 'active' && v != null && ['count', 'money', 'points'].includes(def.unit) ? Math.round((v * totalMs) / elapsedMs) : null;

      out.push({
        id: Number(r.id),
        name: r.name,
        description: r.description,
        metric: def.key,
        metricLabel: def.label,
        unit: def.unit,
        lowerIsBetter: def.lowerIsBetter,
        mode,
        audience,
        userIds,
        targetValue,
        minValue,
        prizes: prizes.length ? prizes : legacyPrize ? [{ place: 1, text: legacyPrize }] : [],
        prize: legacyPrize,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        status,
        participants: standings.length,
        leader: standings[0] && standings[0].value != null && (def.lowerIsBetter || standings[0].value > 0) ? shown(standings[0]) : null,
        standings: standings.slice(0, 50).map(shown),
        myValue: mine?.value ?? null,
        myRank: mine?.place ?? null,
        myProjected: project(mine?.value ?? null),
        team: team
          ? {
              ...team,
              projected: project(team.value),
              top: hideMoney ? team.top.map((t) => ({ ...t, value: null })) : team.top,
            }
          : null,
      });
    }
    return out;
  }

  /**
   * Freeze every ended contest that has no result yet (worker tick). Stores
   * `{standings, team}` so a winner never changes after the end date.
   * Returns the newly frozen contests (for the "contest ended" announcement).
   */
  async freezeEndedContests(companyId: number): Promise<Array<{ id: number; name: string; winners: string[]; goalMet: boolean | null }>> {
    const ended = await this.prisma.$queryRawUnsafe<
      Array<{ id: number; name: string; metric: string; starts_at: Date; ends_at: Date; audience: string | null; user_ids: unknown; mode: string | null; min_value: unknown; target_value: unknown }>
    >(
      `SELECT c.id, c.name, c.metric, c.starts_at, c.ends_at, c.audience, c.user_ids, c.mode, c.min_value, c.target_value
         FROM agent_contests c
         LEFT JOIN agent_contest_results r ON r.contest_id = c.id
        WHERE c.company_id = ? AND c.ends_at < NOW() AND r.id IS NULL
        ORDER BY c.ends_at ASC LIMIT 20`,
      companyId,
    );
    if (!ended.length) return [];
    const config = await this.getConfig(companyId);
    const out: Array<{ id: number; name: string; winners: string[]; goalMet: boolean | null }> = [];
    for (const c of ended) {
      const audience = (['sales', 'ops', 'users'].includes(c.audience ?? '') ? c.audience : 'sales') as Audience;
      const s = await this.standingsFor(companyId, {
        metric: c.metric,
        audience,
        userIds: this.parseJson<number[]>(c.user_ids, []).map(Number),
        mode: c.mode === 'team_goal' ? 'team_goal' : 'ranked',
        startsAt: new Date(c.starts_at),
        endsAt: new Date(c.ends_at),
        minValue: c.min_value == null ? null : num(c.min_value),
        targetValue: c.target_value == null ? null : num(c.target_value),
      });
      const created = await this.prisma.agentContestResult
        .create({
          data: {
            company_id: companyId,
            contest_id: Number(c.id),
            standings: { standings: s.standings, team: s.team } as unknown as object,
            config: config as unknown as object,
          },
        })
        .then(() => true)
        .catch(() => false); // unique contest_id: another tick won
      if (!created) continue;
      out.push({
        id: Number(c.id),
        name: c.name,
        winners: s.standings.filter((x) => x.place === 1).map((x) => x.name),
        goalMet: s.team ? s.team.goalMet : null,
      });
    }
    return out;
  }

  /** Contest wins per user (frozen results, first place with a real value). */
  async contestWins(companyId: number): Promise<Map<number, number>> {
    const rows = await this.prisma.agentContestResult.findMany({
      where: { company_id: companyId },
      select: { standings: true },
    });
    const m = new Map<number, number>();
    for (const r of rows) {
      const raw = r.standings as unknown;
      const st = (Array.isArray(raw) ? raw : (raw as { standings?: unknown[] })?.standings ?? []) as Array<{ userId: number; value: number | null; place?: number | null }>;
      const top = st[0];
      if (!top || top.value == null) continue;
      for (const s of st) {
        const first = s.place != null ? s.place === 1 : s.value === top.value;
        if (first && s.value != null) m.set(s.userId, (m.get(s.userId) ?? 0) + 1);
      }
    }
    return m;
  }

  private contestFields(dto: CreateContestDto | UpdateContestDto) {
    const audience = (dto.audience ?? 'sales') as Audience;
    const userIds = Array.from(new Set((dto.userIds ?? []).map(Number).filter((n) => n > 0))).slice(0, 200);
    if (audience === 'users' && dto.userIds !== undefined && !userIds.length) throw new BadRequestException('Pick at least one person');
    const prizes = (dto.prizes ?? [])
      .map((p) => ({ place: Math.max(1, Math.min(10, Math.trunc(Number(p.place) || 1))), text: String(p.text ?? '').trim().slice(0, 200) }))
      .filter((p) => p.text)
      .slice(0, 10);
    return { audience, userIds, prizes };
  }

  async createContest(actor: Actor, dto: CreateContestDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()))
      throw new BadRequestException('Invalid contest dates');
    if (endsAt <= startsAt) throw new BadRequestException('Contest end must be after its start');
    const def = metricDef(dto.metric);
    const { audience, userIds, prizes } = this.contestFields(dto);
    if (audience !== 'users' && def.board !== audience)
      throw new BadRequestException(`${def.label} is a ${def.board === 'ops' ? 'warehouse' : 'sales'} metric — pick that team`);
    const mode = dto.mode === 'team_goal' ? 'team_goal' : 'ranked';
    if (mode === 'team_goal' && !(Number(dto.targetValue) > 0))
      throw new BadRequestException('A team goal needs a goal number');
    this.assertCanManage(actor, audience, def.board);
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO agent_contests
         (company_id, name, description, metric, target_value, prize, starts_at, ends_at, status,
          created_by_user_id, created_at, audience, user_ids, mode, prizes, min_value)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?)`,
      actor.companyId,
      dto.name.trim(),
      dto.description?.trim() || null,
      def.key,
      dto.targetValue ?? null,
      prizes[0]?.text ?? (dto.prize?.trim() || null),
      startsAt,
      endsAt,
      this.contestStatus(startsAt, endsAt),
      actor.userId,
      audience,
      JSON.stringify(userIds),
      mode,
      JSON.stringify(prizes),
      dto.minValue ?? null,
    );
    return { ok: true };
  }

  async updateContest(actor: Actor, id: number, dto: UpdateContestDto) {
    const existing = await this.prisma.$queryRawUnsafe<
      Array<{ id: number; starts_at: Date; ends_at: Date; metric: string; audience: string | null }>
    >(
      `SELECT id, starts_at, ends_at, metric, audience FROM agent_contests WHERE id = ? AND company_id = ? LIMIT 1`,
      id,
      actor.companyId,
    );
    if (!existing.length) throw new NotFoundException('Contest not found');
    const cur = existing[0];
    if (new Date(cur.ends_at) < new Date()) throw new BadRequestException('This contest has ended — its result is final');
    const def = metricDef(dto.metric ?? cur.metric);
    const audience = (dto.audience ?? cur.audience ?? 'sales') as Audience;
    this.assertCanManage(actor, audience, def.board);
    if (audience !== 'users' && def.board !== audience)
      throw new BadRequestException(`${def.label} is a ${def.board === 'ops' ? 'warehouse' : 'sales'} metric — pick that team`);

    const sets: string[] = [];
    const params: unknown[] = [];
    const push = (col: string, val: unknown) => {
      sets.push(`${col} = ?`);
      params.push(val);
    };
    if (dto.name !== undefined) push('name', dto.name.trim());
    if (dto.description !== undefined) push('description', dto.description?.trim() || null);
    if (dto.metric !== undefined) push('metric', def.key);
    if (dto.targetValue !== undefined) push('target_value', dto.targetValue ?? null);
    if (dto.minValue !== undefined) push('min_value', dto.minValue ?? null);
    if (dto.mode !== undefined) push('mode', dto.mode === 'team_goal' ? 'team_goal' : 'ranked');
    if (dto.audience !== undefined) push('audience', audience);
    if (dto.userIds !== undefined || dto.prizes !== undefined) {
      const f = this.contestFields({ ...dto, audience });
      if (dto.userIds !== undefined) push('user_ids', JSON.stringify(f.userIds));
      if (dto.prizes !== undefined) {
        push('prizes', JSON.stringify(f.prizes));
        push('prize', f.prizes[0]?.text ?? null);
      }
    } else if (dto.prize !== undefined) push('prize', dto.prize?.trim() || null);

    const startsAt = dto.startsAt ? new Date(dto.startsAt) : new Date(cur.starts_at);
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : new Date(cur.ends_at);
    if (dto.startsAt !== undefined || dto.endsAt !== undefined) {
      if (endsAt <= startsAt) throw new BadRequestException('Contest end must be after its start');
      if (dto.startsAt !== undefined) push('starts_at', startsAt);
      if (dto.endsAt !== undefined) push('ends_at', endsAt);
    }
    push('status', this.contestStatus(startsAt, endsAt));
    params.push(id, actor.companyId);
    await this.prisma.$executeRawUnsafe(
      `UPDATE agent_contests SET ${sets.join(', ')} WHERE id = ? AND company_id = ?`,
      ...params,
    );
    return { ok: true };
  }

  async deleteContest(actor: Actor, id: number) {
    const cur = await this.prisma.$queryRawUnsafe<Array<{ metric: string; audience: string | null }>>(
      `SELECT metric, audience FROM agent_contests WHERE id = ? AND company_id = ? LIMIT 1`,
      id,
      actor.companyId,
    );
    if (!cur.length) return { ok: true };
    this.assertCanManage(actor, (cur[0].audience ?? 'sales') as Audience, metricDef(cur[0].metric).board);
    await this.prisma.$executeRawUnsafe(`DELETE FROM agent_contests WHERE id = ? AND company_id = ?`, id, actor.companyId);
    await this.prisma.agentContestResult.deleteMany({ where: { company_id: actor.companyId, contest_id: id } });
    return { ok: true };
  }

  /** "Who would lead right now" preview for the contest builder. */
  async previewContest(
    actor: Actor,
    dto: { metric: string; audience?: string; userIds?: number[]; mode?: string; from?: string; to?: string; targetValue?: number },
  ) {
    const def = metricDef(dto.metric);
    const audience = (['sales', 'ops', 'users'].includes(dto.audience ?? '') ? dto.audience : def.board) as Audience;
    this.assertCanManage(actor, audience, def.board);
    const to = dto.to ? new Date(dto.to) : new Date();
    const from = dto.from ? new Date(dto.from) : new Date(to.getTime() - 7 * 86_400_000);
    const s = await this.standingsFor(actor.companyId, {
      metric: def.key,
      audience,
      userIds: (dto.userIds ?? []).map(Number),
      mode: dto.mode === 'team_goal' ? 'team_goal' : 'ranked',
      startsAt: from,
      endsAt: to,
      minValue: null,
      targetValue: dto.targetValue ?? null,
    });
    return { standings: s.standings.slice(0, 5), team: s.team, participants: s.standings.length };
  }

  // ---------------------------------------------------------------------------
  // Targets
  // ---------------------------------------------------------------------------
  /**
   * Targets with pace + history. Role targets apply to everyone in the role;
   * a personal target for the same metric + period replaces it. Owner/admin
   * see everyone, HR the warehouse team, everyone else only themselves.
   */
  async targets(actor: Actor) {
    const companyId = actor.companyId;
    const rows = await this.prisma.$queryRawUnsafe<
      Array<{ id: number; user_id: number | null; role: string | null; metric: string; target_value: unknown; period_type: string }>
    >(
      `SELECT id, user_id, role, metric, target_value, period_type
         FROM agent_targets WHERE company_id = ? AND active = 1
        ORDER BY id ASC`,
      companyId,
    );
    const members = await this.members(companyId);
    const defs: TargetRowIn[] = rows.map((r) => ({
      id: Number(r.id),
      userId: r.user_id == null ? null : Number(r.user_id),
      role: r.role,
      metric: r.metric,
      periodType: (TARGET_PERIODS as string[]).includes(r.period_type) ? r.period_type : 'monthly',
      targetValue: num(r.target_value),
    }));
    const priv = isPrivilegedRole(actor.role);
    const visible = members.filter((m) =>
      priv ? true : actor.role === 'hr_manager' ? m.board === 'ops' : m.id === actor.userId,
    );
    const resolved = resolveTargets(visible, defs);
    const roleTargets = priv || actor.role === 'hr_manager'
      ? defs
          .filter((d) => d.userId == null && d.role && (priv || boardOfRole(d.role) === 'ops'))
          .map((d) => {
            const def = metricDef(d.metric);
            return {
              id: d.id, role: d.role, metric: def.key, metricLabel: def.label, unit: def.unit,
              lowerIsBetter: def.lowerIsBetter, periodType: d.periodType, targetValue: d.targetValue,
              covers: resolved.filter((x) => x.target.id === d.id).length,
            };
          })
      : [];
    if (!resolved.length) return { items: [], roleTargets };

    const tz = await this.tz(companyId);
    const cal = await this.calendar(companyId);
    const periods = Array.from(new Set(resolved.map((x) => x.target.periodType))) as TargetPeriod[];
    const cur = new Map<TargetPeriod, { w: ReturnType<GamificationService['periodWindow']>; rows: Map<number, MetricRow> }>();
    const hist = new Map<TargetPeriod, Array<{ key: string; rows: Map<number, MetricRow> }>>();
    for (const p of periods) {
      const w = this.periodWindow(p, tz, 0);
      cur.set(p, { w, rows: await this.metricRows(companyId, w.from, new Date()) });
      hist.set(p, await this.history(companyId, p, tz));
    }
    const byId = new Map(members.map((m) => [m.id, m]));
    const items = resolved.map(({ userId, target, fromRole }) => {
      const def = metricDef(target.metric);
      const period = target.periodType as TargetPeriod;
      const c = cur.get(period)!;
      const value = def.value(c.rows.get(userId) ?? this.emptyRow());
      const { elapsed, left } = this.elapsedWork(c.w.days, tz, cal);
      const pace = paceOf(def, value, target.targetValue, elapsed, left);
      const past = (hist.get(period) ?? []).map((h) => {
        const v = def.value(h.rows.get(userId) ?? this.emptyRow());
        return { key: h.key, hit: v == null ? null : goalMet(def, v, target.targetValue) };
      });
      let streak = 0;
      for (const h of past) {
        if (h.hit) streak += 1;
        else break;
      }
      const m = byId.get(userId);
      return {
        id: target.id,
        userId,
        userName: m?.name ?? 'Teammate',
        role: m?.role ?? null,
        fromRole,
        metric: def.key,
        metricLabel: def.label,
        unit: def.unit,
        lowerIsBetter: def.lowerIsBetter,
        periodType: period,
        periodKey: c.w.key,
        targetValue: target.targetValue,
        current: value == null ? null : Math.round(value * 1000) / 1000,
        pct: value == null ? 0 : def.lowerIsBetter ? (value <= target.targetValue ? 100 : Math.max(0, Math.round((target.targetValue / Math.max(value, 1e-9)) * 100))) : target.targetValue > 0 ? Math.min(100, Math.round((value / target.targetValue) * 100)) : 0,
        status: pace.status,
        expected: pace.expected == null ? null : Math.round(pace.expected * 100) / 100,
        needPerDay: pace.needPerDay == null ? null : Math.round(pace.needPerDay * 100) / 100,
        elapsed: Math.round(elapsed * 100) / 100,
        history: past,
        hitStreak: streak,
      };
    });
    // Agents never see a colleague's money (they only get their own anyway).
    return { items, roleTargets };
  }

  /** The last 6 finished periods' metric rows (cached 10 min). */
  private async history(companyId: number, period: TargetPeriod, tz: string | null) {
    const key = `gamification:target-hist:${companyId}:${period}:${this.periodWindow(period, tz, 0).key}`;
    const hit = this.cache.get<Array<{ key: string; rows: Array<[number, MetricRow]> }>>(key);
    if (hit) return hit.map((h) => ({ key: h.key, rows: new Map(h.rows) }));
    const out: Array<{ key: string; rows: Map<number, MetricRow> }> = [];
    for (let i = 1; i <= 6; i++) {
      const w = this.periodWindow(period, tz, i);
      out.push({ key: w.key, rows: await this.metricRows(companyId, w.from, w.end) });
    }
    this.cache.set(key, out.map((h) => ({ key: h.key, rows: [...h.rows.entries()] })), 600);
    return out;
  }

  async setTarget(actor: Actor, dto: SetTargetDto) {
    const def = metricDef(dto.metric);
    if (!isMetricKey(def.key)) throw new BadRequestException('Unknown metric');
    if (!dto.userId && !dto.role) throw new BadRequestException('Pick a person or a role');
    let board: 'sales' | 'ops';
    if (dto.userId) {
      const user = await this.prisma.user.findFirst({
        where: { id: dto.userId, company_id: actor.companyId },
        select: { id: true, role: true },
      });
      if (!user) throw new NotFoundException('Team member not found');
      if (NOT_RANKED_ROLES.has(user.role)) throw new BadRequestException('Owners and admins don’t get targets');
      board = boardOfRole(user.role);
    } else {
      if (NOT_RANKED_ROLES.has(dto.role!)) throw new BadRequestException('Owners and admins don’t get targets');
      board = boardOfRole(dto.role!);
    }
    if (def.board !== board)
      throw new BadRequestException(`${def.label} is a ${def.board === 'ops' ? 'warehouse' : 'sales'} metric`);
    this.assertCanManage(actor, board, def.board);
    const userId = dto.userId ?? null;
    const role = dto.userId ? null : dto.role!;
    // NULLs never collide in a MySQL unique key → find-then-write.
    const existing = await this.prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `SELECT id FROM agent_targets
        WHERE company_id = ? AND metric = ? AND period_type = ?
          AND ${userId ? 'user_id = ?' : 'user_id IS NULL AND role = ?'}
        LIMIT 1`,
      actor.companyId,
      def.key,
      dto.periodType,
      userId ?? role,
    );
    if (existing.length) {
      await this.prisma.$executeRawUnsafe(
        `UPDATE agent_targets SET target_value = ?, active = 1 WHERE id = ? AND company_id = ?`,
        dto.targetValue,
        Number(existing[0].id),
        actor.companyId,
      );
    } else {
      await this.prisma.$executeRawUnsafe(
        `INSERT INTO agent_targets
           (company_id, user_id, role, metric, target_value, period_type, active, created_by_user_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, NOW())`,
        actor.companyId,
        userId,
        role,
        def.key,
        dto.targetValue,
        dto.periodType,
        actor.userId,
      );
    }
    return { ok: true };
  }

  async deleteTarget(actor: Actor, id: number) {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ user_id: number | null; role: string | null; metric: string }>>(
      `SELECT user_id, role, metric FROM agent_targets WHERE id = ? AND company_id = ? LIMIT 1`,
      id,
      actor.companyId,
    );
    if (!rows.length) return { ok: true };
    const def = metricDef(rows[0].metric);
    let board: 'sales' | 'ops' = def.board;
    if (rows[0].role) board = boardOfRole(rows[0].role);
    this.assertCanManage(actor, board, def.board);
    await this.prisma.$executeRawUnsafe(`DELETE FROM agent_targets WHERE id = ? AND company_id = ?`, id, actor.companyId);
    return { ok: true };
  }

  /**
   * Worker: record target hits / behind-pace once per person × target ×
   * period and return them for announcing. Never throws.
   */
  async targetEvents(companyId: number): Promise<Array<{ kind: 'hit' | 'behind'; userId: number; label: string }>> {
    const owner: Actor = { userId: 0, companyId, role: 'owner' };
    const { items } = await this.targets(owner).catch(() => ({ items: [] as Awaited<ReturnType<GamificationService['targets']>>['items'] }));
    const out: Array<{ kind: 'hit' | 'behind'; userId: number; label: string }> = [];
    for (const t of items) {
      let kind: 'hit' | 'behind' | null = null;
      if (t.status === 'done') kind = 'hit';
      else if (t.status === 'behind' && t.elapsed >= 0.6 && !t.lowerIsBetter) kind = 'behind';
      if (!kind) continue;
      const created = await this.prisma.agentTargetHit
        .create({ data: { company_id: companyId, target_id: t.id, user_id: t.userId, period_key: t.periodKey, kind } })
        .then(() => true)
        .catch(() => false);
      if (created) out.push({ kind, userId: t.userId, label: `${t.metricLabel} · ${t.periodType}` });
    }
    return out;
  }
}
