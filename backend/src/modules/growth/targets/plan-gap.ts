/**
 * Why a month is off its sales target, in parts that add up to the gap exactly.
 * Pure, unit-tested (plan-gap.spec.ts).
 */
export type GapPart = 'orders' | 'aov' | 'discounts' | 'cancelled' | 'returned';
export interface Shares { discounts: number; cancelled: number; returned: number }

export interface GapInput {
  /** Target due so far and sales so far, both in the target's figure. */
  expected: number;
  actual: number;
  orders: number;
  gross: number;
  lost: Shares;
  /** Shares of gross in settled months, and the usual order size (gross). */
  usual: Shares & { perOrder: number };
  /**
   * true = `actual` is the real net of a finished month, so all five parts are known.
   * false = gross, or the net of a running month, which is valued at the usual share.
   */
  settledNet: boolean;
}

/**
 * keep = what stays of gross. Target turned into orders at the usual order size;
 * missing orders, other order sizes, then whatever was lost beyond the usual.
 */
export function gapParts(x: GapInput): Array<{ key: GapPart; value: number }> {
  const usualKeep = 1 - x.usual.discounts - x.usual.cancelled - x.usual.returned;
  const keep = x.settledNet ? usualKeep : x.gross > 0 ? x.actual / x.gross : 0;
  if (!(keep > 0) || !(x.usual.perOrder > 0)) return [{ key: 'orders', value: x.actual - x.expected }];
  const planned = x.expected / keep / x.usual.perOrder;
  const perOrder = x.orders > 0 ? x.gross / x.orders : x.usual.perOrder;
  const parts: Array<{ key: GapPart; value: number }> = [
    { key: 'orders', value: (x.orders - planned) * x.usual.perOrder * keep },
    { key: 'aov', value: x.orders * (perOrder - x.usual.perOrder) * keep },
  ];
  if (x.settledNet) for (const k of ['discounts', 'cancelled', 'returned'] as const) parts.push({ key: k, value: -(x.lost[k] - x.usual[k] * x.gross) });
  return parts;
}

export interface PlanGap {
  /** 0 = every brand with a target. */
  brandId: number;
  name: string;
  basis: 'gross' | 'net';
  expected: number;
  actual: number;
  gap: number;
  orders: number;
  gross: number;
  parts: Array<{ key: GapPart; value: number }>;
  /** Shares of gross now and usually. */
  losses: Record<'discounts' | 'cancelled' | 'returned', { now: number; usual: number }>;
}

/** How much more one sold unit costs in ads than planned; null = on plan, or too early to say. */
export function costOver(p: { units: number; sold: number; spend: number; adBudget: number | null }): number | null {
  if (!p.adBudget || !p.units || p.sold < 10) return null;
  const over = p.spend / p.sold / (p.adBudget / p.units) - 1;
  return over > 0.15 ? over : null;
}
