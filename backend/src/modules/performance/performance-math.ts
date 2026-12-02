/**
 * Agent performance — the ONE set of rules every per-agent screen uses
 * (Performance hub, leaderboard, dashboards, reports). Pure + unit-tested
 * (performance-math.spec.ts, in jest.unit.config.js).
 *
 * Owner-approved sales rule (2026-12-01):
 *  - An agent's SALES = orders they CREATED (order_attributions kind 'created').
 *    Confirming someone else's order counts as "Confirmed", never as sales.
 *  - Bucketed by the day the order was PLACED (tenant clock, done by callers).
 *  - Net sales = placed − cancelled − returned, valued AFTER discount with no
 *    shipping/tax (common/utils/sales.ts). A late return lowers the month the
 *    order was placed in, never a later month.
 *  - Split under the headline: Delivered · Pending · Returned (+ Gross).
 */

export type OrderOutcome = 'delivered' | 'pending' | 'returned' | 'cancelled';

/** What we know about one order the agent created. */
export interface OrderFacts {
  /** Order money after discount, no shipping/tax. null = not mirrored yet. */
  net: number | null;
  /** Item value before discount (net + discounts). */
  gross: number | null;
  currency: string | null;
  cancelled: boolean;
  /** Parcel came back (rtoSql rule: received OR status returned/failed). */
  returned: boolean;
  delivered: boolean;
  /** Handed to a courier (a non-replacement parcel that wasn't cancelled before pickup). */
  shipped?: boolean;
  /** The returned parcel was scanned back in at the warehouse. */
  received?: boolean;
  /** Ledger value used only when the order isn't in the mirror yet. */
  fallbackValue: number | null;
  source: string | null;
}

/** Return before cancel: receiving a return also cancels the Shopify order. */
export function outcomeOf(o: Pick<OrderFacts, 'cancelled' | 'returned' | 'delivered'>): OrderOutcome {
  if (o.returned) return 'returned';
  if (o.cancelled) return 'cancelled';
  if (o.delivered) return 'delivered';
  return 'pending';
}

export interface SalesStats {
  /** Orders placed (every outcome) that are real sales (free/PR excluded). */
  placed: number;
  /** placed − cancelled − returned. */
  kept: number;
  net: number;
  gross: number;
  delivered: number;
  deliveredValue: number;
  pending: number;
  pendingValue: number;
  returned: number;
  returnedValue: number;
  cancelled: number;
  cancelledValue: number;
  /** Orders handed to a courier (funnel step; returned ones included). */
  shipped: number;
  shippedValue: number;
  /** Funnel split (after-discount values). in transit + not shipped = pending. */
  inTransit: number;
  inTransitValue: number;
  notShipped: number;
  notShippedValue: number;
  /** Returned = failed on the way back (not received yet) + physically received. */
  failedOut: number;
  failedOutValue: number;
  returnedBack: number;
  returnedBackValue: number;
  /** Kept orders recovered from abandoned carts (subset of kept). */
  carts: number;
  /** Net per currency (multi-store tenants can sell in two). */
  byCurrency: Record<string, number>;
  currency: string | null;
}

export function emptySales(): SalesStats {
  return {
    placed: 0, kept: 0, net: 0, gross: 0,
    delivered: 0, deliveredValue: 0, pending: 0, pendingValue: 0,
    returned: 0, returnedValue: 0, cancelled: 0, cancelledValue: 0,
    shipped: 0, shippedValue: 0, inTransit: 0, inTransitValue: 0, notShipped: 0, notShippedValue: 0,
    failedOut: 0, failedOutValue: 0, returnedBack: 0, returnedBackValue: 0, carts: 0, byCurrency: {}, currency: null,
  };
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * A mirrored order whose after-discount value is 0 is not a sale (PR gift
 * packages are 100%-discount orders; free replacements). Unmirrored orders
 * are counted on the ledger value until the mirror catches up.
 */
export function isRealSale(o: Pick<OrderFacts, 'net' | 'fallbackValue'>): boolean {
  if (o.net != null) return o.net > 0;
  return (o.fallbackValue ?? 0) > 0;
}

/** Fold one created order into an agent's stats (mutates + returns `s`). */
export function addOrder(s: SalesStats, o: OrderFacts): SalesStats {
  if (!isRealSale(o)) return s;
  const value = o.net ?? o.fallbackValue ?? 0;
  const gross = o.gross ?? value;
  s.placed += 1;
  s.gross += gross;
  const shipped = !!(o.shipped || o.delivered || o.returned);
  if (shipped) {
    s.shipped += 1;
    s.shippedValue += value;
  }
  const outcome = outcomeOf(o);
  if (outcome === 'returned') {
    s.returned += 1;
    s.returnedValue += value;
    if (o.received) {
      s.returnedBack += 1;
      s.returnedBackValue += value;
    } else {
      s.failedOut += 1;
      s.failedOutValue += value;
    }
  } else if (outcome === 'cancelled') {
    s.cancelled += 1;
    s.cancelledValue += value;
  } else {
    s.kept += 1;
    s.net += value;
    if (o.currency) s.byCurrency[o.currency] = (s.byCurrency[o.currency] ?? 0) + value;
    if (o.source === 'abandoned_cart') s.carts += 1;
    if (outcome === 'delivered') {
      s.delivered += 1;
      s.deliveredValue += value;
    } else {
      s.pending += 1;
      s.pendingValue += value;
      if (shipped) {
        s.inTransit += 1;
        s.inTransitValue += value;
      } else {
        s.notShipped += 1;
        s.notShippedValue += value;
      }
    }
  }
  return s;
}

/** Round money + pick the headline currency (the one with most net). */
export function finishSales(s: SalesStats): SalesStats {
  for (const k of ['net', 'gross', 'deliveredValue', 'pendingValue', 'returnedValue', 'cancelledValue', 'shippedValue', 'inTransitValue', 'notShippedValue', 'failedOutValue', 'returnedBackValue'] as const) {
    s[k] = r2(s[k]);
  }
  for (const c of Object.keys(s.byCurrency)) s.byCurrency[c] = r2(s.byCurrency[c]);
  const top = Object.entries(s.byCurrency).sort((a, b) => b[1] - a[1])[0];
  s.currency = top ? top[0] : s.currency;
  return s;
}

/**
 * THE return rate (owner choice 2026-12-01): returned ÷ SHIPPED parcels
 * (parcels still on the way count in the base). 0..1, null when nothing
 * shipped. Every card — tiles, table, funnel, cities, chart, coach,
 * contests, targets — uses this one rule.
 */
export function returnRate(s: Pick<SalesStats, 'shipped' | 'returned'>): number | null {
  return s.shipped > 0 ? s.returned / s.shipped : null;
}

// ── Points ────────────────────────────────────────────────────────────────

export const MIN_REPLIES_FOR_SPEED = 10;
export const MIN_CHATS_FOR_CONVERSION = 10;

export interface SalesPointsConfig {
  perOrder: number;
  perRevenue1000: number;
  perChat: number;
  perCartRecovered: number;
  conversionBonusMax: number;
  speedBonusMax: number;
  fastSec: number;
  slowSec: number;
}

export interface SalesPointsInput {
  kept: number;
  carts: number;
  net: number;
  chats: number;
  replies: number;
  medianRespSec: number | null;
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Conversion with a minimum sample; never above 100%. */
export function conversionOf(kept: number, chats: number): number {
  return chats >= MIN_CHATS_FOR_CONVERSION ? clamp01(kept / chats) : 0;
}

/**
 * Sales-board points. A recovered cart scores the cart rate INSTEAD of the
 * order rate (it used to score both). Speed/conversion bonuses need a real
 * sample (1 lucky reply used to earn the full speed bonus).
 */
export function salesPoints(m: SalesPointsInput, p: SalesPointsConfig): number {
  const plainOrders = Math.max(0, m.kept - m.carts);
  let speed = 0;
  if (m.medianRespSec != null && m.replies >= MIN_REPLIES_FOR_SPEED) {
    speed = clamp01((p.slowSec - m.medianRespSec) / Math.max(1, p.slowSec - p.fastSec));
  }
  return (
    p.perOrder * plainOrders +
    p.perCartRecovered * m.carts +
    p.perRevenue1000 * (m.net / 1000) +
    p.perChat * m.chats +
    p.conversionBonusMax * conversionOf(m.kept, m.chats) +
    p.speedBonusMax * speed
  );
}

export interface OpsPointsConfig {
  perPacked: number;
  perBooked: number;
  perDispatched: number;
  perReturnReceived: number;
  perPackError: number;
}

export const DEFAULT_OPS_POINTS: OpsPointsConfig = {
  perPacked: 2,
  perBooked: 1,
  perDispatched: 0.5,
  perReturnReceived: 1,
  perPackError: 10,
};

export interface OpsCounts {
  packed: number;
  booked: number;
  dispatched: number;
  returnsReceived: number;
  packErrors: number;
}

export function emptyOps(): OpsCounts {
  return { packed: 0, booked: 0, dispatched: 0, returnsReceived: 0, packErrors: 0 };
}

/** Ops-board points (warehouse team). Errors cost points; never below 0. */
export function opsPoints(o: OpsCounts, p: OpsPointsConfig = DEFAULT_OPS_POINTS): number {
  return Math.max(
    0,
    p.perPacked * o.packed +
      p.perBooked * o.booked +
      p.perDispatched * o.dispatched +
      p.perReturnReceived * o.returnsReceived -
      p.perPackError * o.packErrors,
  );
}

/** Pack accuracy 0..1 (null when nothing packed). */
export function packAccuracy(o: Pick<OpsCounts, 'packed' | 'packErrors'>): number | null {
  return o.packed > 0 ? clamp01(1 - o.packErrors / o.packed) : null;
}

// ── Ranking ───────────────────────────────────────────────────────────────

/** Standard competition ranking: ties share a rank, the next rank skips. */
export function rankOf<T extends { userId: number; value: number }>(
  rows: T[],
  higherBetter = true,
): Map<number, number> {
  const sorted = [...rows].sort((a, b) => (higherBetter ? b.value - a.value : a.value - b.value));
  const map = new Map<number, number>();
  let rank = 0;
  let prev: number | undefined;
  sorted.forEach((r, i) => {
    if (prev === undefined || r.value !== prev) {
      rank = i + 1;
      prev = r.value;
    }
    map.set(r.userId, rank);
  });
  return map;
}

// ── Levels / XP ───────────────────────────────────────────────────────────

export interface LevelDef {
  level: number;
  xp: number;
  title: string;
}

/** XP needed to REACH each level (lifetime points). */
export const LEVELS: LevelDef[] = [
  { level: 1, xp: 0, title: 'Starter' },
  { level: 2, xp: 150, title: 'Rookie' },
  { level: 3, xp: 400, title: 'Regular' },
  { level: 4, xp: 800, title: 'Reliable' },
  { level: 5, xp: 1500, title: 'Pro' },
  { level: 6, xp: 2500, title: 'Expert' },
  { level: 7, xp: 4000, title: 'Closer' },
  { level: 8, xp: 6000, title: 'Star' },
  { level: 9, xp: 9000, title: 'Champion' },
  { level: 10, xp: 13000, title: 'Legend' },
];

export function levelOf(xp: number): {
  level: number;
  title: string;
  xp: number;
  levelXp: number;
  nextXp: number | null;
  progress: number;
} {
  const x = Math.max(0, Math.floor(xp));
  let cur = LEVELS[0];
  for (const l of LEVELS) if (x >= l.xp) cur = l;
  const next = LEVELS.find((l) => l.level === cur.level + 1) ?? null;
  const progress = next ? clamp01((x - cur.xp) / (next.xp - cur.xp)) : 1;
  return { level: cur.level, title: cur.title, xp: x, levelXp: cur.xp, nextXp: next?.xp ?? null, progress };
}

// ── Streaks ───────────────────────────────────────────────────────────────

/**
 * Consecutive WORK days (newest first) with activity. `days` = tenant days
 * YYYY-MM-DD from today backwards, each flagged work/off + active. Off days
 * (weekly off, holiday, leave) neither break nor extend a streak. Today not
 * being active yet doesn't break it either (the day isn't over).
 */
export function streakOf(days: { date: string; work: boolean; active: boolean }[]): number {
  let streak = 0;
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    if (!d.work) continue;
    if (d.active) streak += 1;
    else if (i === 0) continue;
    else break;
  }
  return streak;
}

// ── Achievements ──────────────────────────────────────────────────────────

export interface AchievementInput {
  lifetimeKept: number;
  streak: number;
  bestWeekMedianRespSec: number | null;
  monthReturnRate: number | null;
  /** Orders shipped this month (min sample for the return-rate badge). */
  monthShipped: number;
  lifetimeCarts: number;
  confirmRate: number | null;
  contestWins: number;
  lifetimePacked: number;
  packAccuracy: number | null;
  board: 'sales' | 'ops';
}

export interface AchievementDef {
  key: string;
  name: string;
  hint: string;
  board: 'sales' | 'ops' | 'any';
  test: (a: AchievementInput) => boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { key: 'first_100', name: 'First 100', hint: '100 orders created', board: 'sales', test: (a) => a.lifetimeKept >= 100 },
  { key: 'orders_500', name: 'Five hundred', hint: '500 orders created', board: 'sales', test: (a) => a.lifetimeKept >= 500 },
  { key: 'speed_demon', name: 'Speed demon', hint: 'Median first reply under 1 min for a week', board: 'sales', test: (a) => a.bestWeekMedianRespSec != null && a.bestWeekMedianRespSec <= 60 },
  { key: 'clean_month', name: 'Clean month', hint: 'Return rate under 10% (20+ shipped)', board: 'sales', test: (a) => a.monthShipped >= 20 && a.monthReturnRate != null && a.monthReturnRate < 0.1 },
  { key: 'cart_saver', name: 'Cart saver', hint: '10 abandoned carts recovered', board: 'sales', test: (a) => a.lifetimeCarts >= 10 },
  { key: 'sharpshooter', name: 'Sharpshooter', hint: '95% of your orders confirmed', board: 'sales', test: (a) => a.confirmRate != null && a.confirmRate >= 0.95 && a.lifetimeKept >= 30 },
  { key: 'streak_7', name: '7-day streak', hint: 'Active 7 work days in a row', board: 'any', test: (a) => a.streak >= 7 },
  { key: 'streak_30', name: '30-day streak', hint: 'Active 30 work days in a row', board: 'any', test: (a) => a.streak >= 30 },
  { key: 'champion', name: 'Champion', hint: 'Win a contest', board: 'any', test: (a) => a.contestWins >= 1 },
  { key: 'packer_1000', name: 'Thousand packs', hint: '1,000 parcels packed', board: 'ops', test: (a) => a.lifetimePacked >= 1000 },
  { key: 'zero_errors', name: 'Zero errors', hint: '99.9% pack accuracy (200+ parcels)', board: 'ops', test: (a) => a.lifetimePacked >= 200 && a.packAccuracy != null && a.packAccuracy >= 0.999 },
];

export function earnedAchievements(a: AchievementInput): string[] {
  return ACHIEVEMENTS.filter((d) => (d.board === 'any' || d.board === a.board) && d.test(a)).map((d) => d.key);
}

// ── Metric catalogue (contests + targets) ─────────────────────────────────

export type PerfMetricKey =
  | 'net'
  | 'orders'
  | 'delivered'
  | 'delivered_value'
  | 'confirmed'
  | 'carts'
  | 'return_rate'
  | 'first_reply'
  | 'chats'
  | 'points'
  | 'packed'
  | 'booked'
  | 'returns_received'
  | 'pack_accuracy'
  | 'ops_points';

export type MetricUnit = 'count' | 'money' | 'pct' | 'seconds' | 'points';

/** What a metric reads (the AgentPerf shape + points). */
export interface MetricRow {
  sales: Pick<SalesStats, 'kept' | 'net' | 'delivered' | 'deliveredValue' | 'returned' | 'shipped' | 'carts'>;
  confirmed: number;
  ops: OpsCounts;
  chats: number;
  replies: number;
  medianRespSec: number | null;
  points?: number;
}

export interface PerfMetricDef {
  key: PerfMetricKey;
  label: string;
  board: 'sales' | 'ops';
  unit: MetricUnit;
  lowerIsBetter: boolean;
  /** null = not enough data yet to judge (min sample). */
  value: (r: MetricRow) => number | null;
}

const MIN_SHIPPED_FOR_RATE = 10;
const MIN_PACKED_FOR_ACCURACY = 20;

export const PERF_METRICS: PerfMetricDef[] = [
  { key: 'net', label: 'Net sales', board: 'sales', unit: 'money', lowerIsBetter: false, value: (r) => r.sales.net },
  { key: 'orders', label: 'Orders created', board: 'sales', unit: 'count', lowerIsBetter: false, value: (r) => r.sales.kept },
  { key: 'delivered', label: 'Orders delivered', board: 'sales', unit: 'count', lowerIsBetter: false, value: (r) => r.sales.delivered },
  { key: 'delivered_value', label: 'Delivered sales', board: 'sales', unit: 'money', lowerIsBetter: false, value: (r) => r.sales.deliveredValue },
  { key: 'confirmed', label: 'Orders confirmed', board: 'sales', unit: 'count', lowerIsBetter: false, value: (r) => r.confirmed },
  { key: 'carts', label: 'Carts recovered', board: 'sales', unit: 'count', lowerIsBetter: false, value: (r) => r.sales.carts },
  {
    key: 'return_rate', label: 'Return rate', board: 'sales', unit: 'pct', lowerIsBetter: true,
    value: (r) => (r.sales.shipped >= MIN_SHIPPED_FOR_RATE ? r.sales.returned / r.sales.shipped : null),
  },
  {
    key: 'first_reply', label: 'First reply time', board: 'sales', unit: 'seconds', lowerIsBetter: true,
    value: (r) => (r.replies >= MIN_REPLIES_FOR_SPEED ? r.medianRespSec : null),
  },
  { key: 'chats', label: 'Chats handled', board: 'sales', unit: 'count', lowerIsBetter: false, value: (r) => r.chats },
  { key: 'points', label: 'Points', board: 'sales', unit: 'points', lowerIsBetter: false, value: (r) => r.points ?? 0 },
  { key: 'packed', label: 'Parcels packed', board: 'ops', unit: 'count', lowerIsBetter: false, value: (r) => r.ops.packed },
  { key: 'booked', label: 'Parcels booked', board: 'ops', unit: 'count', lowerIsBetter: false, value: (r) => r.ops.booked },
  { key: 'returns_received', label: 'Returns received', board: 'ops', unit: 'count', lowerIsBetter: false, value: (r) => r.ops.returnsReceived },
  {
    key: 'pack_accuracy', label: 'Pack accuracy', board: 'ops', unit: 'pct', lowerIsBetter: false,
    value: (r) => (r.ops.packed >= MIN_PACKED_FOR_ACCURACY ? packAccuracy(r.ops) : null),
  },
  { key: 'ops_points', label: 'Ops points', board: 'ops', unit: 'points', lowerIsBetter: false, value: (r) => r.points ?? 0 },
];

/** Old contest/target metric names map onto the catalogue. */
const LEGACY_METRIC: Record<string, PerfMetricKey> = { revenue: 'net', conversion: 'orders' };

export function metricDef(key: string | null | undefined): PerfMetricDef {
  const k = (LEGACY_METRIC[key ?? ''] ?? key) as PerfMetricKey;
  return PERF_METRICS.find((m) => m.key === k) ?? PERF_METRICS[1];
}

export function isMetricKey(k: unknown): k is PerfMetricKey {
  return typeof k === 'string' && PERF_METRICS.some((m) => m.key === k);
}

/** Sort for a ranked contest: best first; people without enough data last. */
export function rankStandings<T extends { userId: number; name: string; value: number | null }>(
  rows: T[],
  lowerIsBetter: boolean,
): (T & { place: number | null })[] {
  const judged = rows.filter((r) => r.value != null);
  const unjudged = rows.filter((r) => r.value == null);
  judged.sort((a, b) => (lowerIsBetter ? a.value! - b.value! : b.value! - a.value!) || a.name.localeCompare(b.name));
  const places = rankOf(judged.map((r) => ({ userId: r.userId, value: lowerIsBetter ? -r.value! : r.value! })));
  return [
    ...judged.map((r) => ({ ...r, place: places.get(r.userId) ?? null })),
    ...unjudged.sort((a, b) => a.name.localeCompare(b.name)).map((r) => ({ ...r, place: null })),
  ];
}

/**
 * The team's combined number for a team-goal contest. Counts and money add
 * up; rates use the team's own totals (not an average of averages); reply
 * time = median of the members' medians.
 */
export function teamValue(def: PerfMetricDef, rows: MetricRow[]): number | null {
  if (!rows.length) return null;
  if (def.key === 'return_rate') {
    const shipped = rows.reduce((t, r) => t + r.sales.shipped, 0);
    return shipped ? rows.reduce((t, r) => t + r.sales.returned, 0) / shipped : null;
  }
  if (def.key === 'pack_accuracy') {
    const packed = rows.reduce((t, r) => t + r.ops.packed, 0);
    return packed ? clamp01(1 - rows.reduce((t, r) => t + r.ops.packErrors, 0) / packed) : null;
  }
  if (def.key === 'first_reply') {
    const v = rows.map((r) => r.medianRespSec).filter((x): x is number => x != null).sort((a, b) => a - b);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
  }
  return rows.reduce((t, r) => t + (def.value(r) ?? 0), 0);
}

/** Has the value reached the goal? (lower-is-better: at or under it). */
export function goalMet(def: PerfMetricDef, value: number | null, goal: number | null): boolean {
  if (value == null || goal == null) return false;
  return def.lowerIsBetter ? value <= goal : value >= goal;
}

// ── Targets ───────────────────────────────────────────────────────────────

export interface TargetRowIn {
  id: number;
  userId: number | null;
  role: string | null;
  metric: string;
  periodType: string;
  targetValue: number;
}

/**
 * Which targets apply to each member. A role target applies to every member
 * of that role; a personal target for the same metric + period REPLACES it.
 */
export function resolveTargets(
  members: { id: number; role: string }[],
  rows: TargetRowIn[],
): { userId: number; target: TargetRowIn; fromRole: boolean }[] {
  const out: { userId: number; target: TargetRowIn; fromRole: boolean }[] = [];
  for (const m of members) {
    const personal = rows.filter((r) => r.userId === m.id);
    const taken = new Set(personal.map((r) => `${metricDef(r.metric).key}:${r.periodType}`));
    for (const r of personal) out.push({ userId: m.id, target: r, fromRole: false });
    for (const r of rows) {
      if (r.userId != null || r.role !== m.role) continue;
      const k = `${metricDef(r.metric).key}:${r.periodType}`;
      if (taken.has(k)) continue;
      taken.add(k);
      out.push({ userId: m.id, target: r, fromRole: true });
    }
  }
  return out;
}

export type PaceStatus = 'done' | 'ahead' | 'on_track' | 'behind' | 'no_data';

/**
 * Pace of one target. `elapsed` = share of the period's WORK time already gone
 * (0..1). Higher-is-better: compare with target x elapsed. Lower-is-better
 * (return rate, reply time): on track while at or under the target.
 */
export function paceOf(
  def: PerfMetricDef,
  current: number | null,
  target: number,
  elapsed: number,
  workDaysLeft: number,
): { status: PaceStatus; expected: number | null; needPerDay: number | null } {
  if (current == null) return { status: 'no_data', expected: null, needPerDay: null };
  if (def.lowerIsBetter) {
    return { status: current <= target ? 'on_track' : 'behind', expected: null, needPerDay: null };
  }
  if (current >= target) return { status: 'done', expected: target, needPerDay: 0 };
  const e = clamp01(elapsed);
  const expected = target * e;
  const needPerDay = workDaysLeft > 0 ? (target - current) / workDaysLeft : null;
  if (e < 0.05) return { status: 'on_track', expected, needPerDay };
  const ratio = expected > 0 ? current / expected : 1;
  return { status: ratio >= 1.05 ? 'ahead' : ratio >= 0.9 ? 'on_track' : 'behind', expected, needPerDay };
}

/**
 * Month-end projection at the current pace: amount ÷ share of the month gone.
 * Null when too little of the month has passed to say (< 2 days) or the month
 * is over (the amount is then final).
 */
export function projectMonth(amount: number, elapsedMs: number, monthMs: number): number | null {
  if (!(monthMs > 0) || elapsedMs >= monthMs) return null;
  if (elapsedMs < 2 * 86_400_000) return null;
  return Math.round((amount * monthMs) / elapsedMs);
}

/**
 * The closest colleague ahead on net sales and how much more they have sold.
 * Null when nobody is ahead (or the amounts aren't shared).
 */
export function salesGap(
  mine: { userId: number; net: number | null },
  rows: { userId: number; name: string; net: number | null }[],
): { name: string; amount: number } | null {
  if (mine.net == null) return null;
  const ahead = rows
    .filter((r) => r.userId !== mine.userId && r.net != null && r.net > mine.net!)
    .sort((a, b) => a.net! - b.net!)[0];
  return ahead ? { name: ahead.name, amount: Math.round(ahead.net! - mine.net) } : null;
}

export type ShoutoutPick = {
  sales: { userId: number; name: string; orders: number; net: number } | null;
  ops: { userId: number; name: string; packed: number } | null;
};

/**
 * Yesterday's shout-out: the seller with the highest net sales (ties → more
 * orders kept) and the packer with the most parcels. Nobody with zero wins.
 */
export function pickShoutout(
  rows: { userId: number; name: string; board: 'sales' | 'ops'; kept: number; net: number; packed: number }[],
): ShoutoutPick {
  const sales = rows
    .filter((r) => r.board === 'sales' && r.kept > 0 && r.net > 0)
    .sort((a, b) => b.net - a.net || b.kept - a.kept || a.name.localeCompare(b.name))[0];
  const ops = rows
    .filter((r) => r.board === 'ops' && r.packed > 0)
    .sort((a, b) => b.packed - a.packed || a.name.localeCompare(b.name))[0];
  return {
    sales: sales ? { userId: sales.userId, name: sales.name, orders: sales.kept, net: Math.round(sales.net) } : null,
    ops: ops ? { userId: ops.userId, name: ops.name, packed: ops.packed } : null,
  };
}
