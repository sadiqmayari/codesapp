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
    shipped: 0, carts: 0, byCurrency: {}, currency: null,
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
  if (o.shipped || o.delivered || o.returned) s.shipped += 1;
  const outcome = outcomeOf(o);
  if (outcome === 'returned') {
    s.returned += 1;
    s.returnedValue += value;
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
    }
  }
  return s;
}

/** Round money + pick the headline currency (the one with most net). */
export function finishSales(s: SalesStats): SalesStats {
  for (const k of ['net', 'gross', 'deliveredValue', 'pendingValue', 'returnedValue', 'cancelledValue'] as const) {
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
