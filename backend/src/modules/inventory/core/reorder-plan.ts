/**
 * Inventory v3: the ONE reorder planner (pure, unit-tested in
 * reorder-plan.spec.ts). Used by the PO page, the reorder planner page,
 * low-stock alerts, the dashboard and analytics, so every screen agrees.
 *
 * demand    : units per day, recent weeks weighted, out-of-stock days left out
 * safety    : z(service level) × σ(daily demand) × √lead time
 * suggested : demand × (lead + cover) + safety − ready to sell − on the way,
 *             at least the minimum order, rounded up to the pack size
 * low       : days of cover (incl. stock arriving before the lead time) <
 *             lead time + safety days
 */

export const Z_FOR: Record<number, number> = { 90: 1.2816, 95: 1.6449, 98: 2.0537 };

export interface Demand {
  perDay: number;
  sigma: number;
  daysUsed: number;
}

/**
 * `daily[i]` = units sold i days ago … (index 0 = oldest). `out[i]` = the item
 * had no stock that day (left out so a stockout doesn't look like no demand).
 * Blend: 60% the last 28 in-stock days, 40% the last 90.
 */
export function demandRate(daily: number[], out?: boolean[]): Demand {
  const days = daily.map((u, i) => ({ u: Math.max(0, u), out: !!out?.[i] })).filter((d) => !d.out);
  if (!days.length) return { perDay: 0, sigma: 0, daysUsed: 0 };
  const last = (n: number) => days.slice(-n);
  const avg = (xs: Array<{ u: number }>) => (xs.length ? xs.reduce((a, x) => a + x.u, 0) / xs.length : 0);
  const a28 = avg(last(28));
  const a90 = avg(last(90));
  const perDay = days.length >= 28 ? 0.6 * a28 + 0.4 * a90 : a90;
  const all = last(90);
  const mean = avg(all);
  const sigma = all.length > 1 ? Math.sqrt(all.reduce((a, x) => a + (x.u - mean) ** 2, 0) / (all.length - 1)) : 0;
  return { perDay: round(perDay, 3), sigma: round(sigma, 3), daysUsed: days.length };
}

export function safetyStock(sigma: number, leadDays: number, serviceLevel: number): number {
  const z = Z_FOR[serviceLevel] ?? Z_FOR[95];
  return Math.ceil(z * Math.max(0, sigma) * Math.sqrt(Math.max(0, leadDays)));
}

export interface PlanInput {
  perDay: number;
  sigma: number;
  /** stock − held */
  readyToSell: number;
  /** open purchase orders still to arrive */
  incoming: Array<{ qty: number; at: Date | null }>;
  leadDays: number;
  coverDays: number;
  safetyDays: number;
  serviceLevel: number;
  moq?: number | null;
  packSize?: number | null;
  now?: Date;
}

export interface PlanOut {
  daysCover: number | null;
  stockoutOn: string | null;
  safety: number;
  suggested: number;
  low: boolean;
  out: boolean;
  why: string;
}

const DAY = 86_400_000;

export function planItem(i: PlanInput): PlanOut {
  const now = i.now ?? new Date();
  const ready = Math.max(0, i.readyToSell);
  const safety = i.perDay > 0 ? safetyStock(i.sigma, i.leadDays, i.serviceLevel) : 0;
  const incomingTotal = i.incoming.reduce((a, x) => a + Math.max(0, x.qty), 0);
  // stock arriving before a new order could arrive counts towards cover
  const soon = i.incoming.filter((x) => !x.at || x.at.getTime() <= now.getTime() + i.leadDays * DAY).reduce((a, x) => a + Math.max(0, x.qty), 0);
  let daysCover: number | null = null;
  let stockoutOn: string | null = null;
  if (i.perDay > 0) {
    daysCover = round((ready + soon) / i.perDay, 1);
    // walk forward day by day with deliveries landing on their date
    let stock = ready;
    const arrivals = i.incoming
      .filter((x) => x.qty > 0)
      .map((x) => ({ day: x.at ? Math.max(0, Math.ceil((x.at.getTime() - now.getTime()) / DAY)) : i.leadDays, qty: x.qty }));
    for (let d = 0; d < 400; d++) {
      for (const a of arrivals) if (a.day === d) stock += a.qty;
      stock -= i.perDay;
      if (stock < 0) {
        stockoutOn = new Date(now.getTime() + d * DAY).toISOString().slice(0, 10);
        break;
      }
    }
  }
  let need = i.perDay * (i.leadDays + i.coverDays) + safety - ready - incomingTotal;
  let suggested = 0;
  if (need > 0 && i.perDay > 0) {
    suggested = Math.ceil(need);
    if (i.moq && suggested < i.moq) suggested = i.moq;
    if (i.packSize && i.packSize > 1) suggested = Math.ceil(suggested / i.packSize) * i.packSize;
  }
  need = Math.max(0, need);
  const out = i.readyToSell <= 0;
  const low = !out && daysCover != null && daysCover < i.leadDays + i.safetyDays;
  const why =
    i.perDay <= 0
      ? 'No sales in the last 90 days'
      : `Sells ${round(i.perDay, 1)}/day · lasts ${daysCover ?? 0} days · supplier takes ${i.leadDays} days${safety ? ` · safety ${safety}` : ''}`;
  return { daysCover, stockoutOn, safety, suggested, low, out, why };
}

/**
 * Keep the most urgent items (earliest stockout) inside a budget. Items that
 * don't fit are cut to what fits (whole packs) or dropped.
 */
export function applyBudget<T extends { suggested: number; unitCost: number | null; stockoutOn: string | null; packSize?: number | null }>(rows: T[], budget: number): T[] {
  if (!(budget > 0)) return rows;
  const sorted = [...rows].sort((a, b) => (a.stockoutOn ?? '9999').localeCompare(b.stockoutOn ?? '9999'));
  let left = budget;
  return sorted.map((r) => {
    const cost = r.unitCost ?? 0;
    if (!r.suggested || cost <= 0) return r;
    const total = r.suggested * cost;
    if (total <= left) {
      left -= total;
      return r;
    }
    const pack = r.packSize && r.packSize > 1 ? r.packSize : 1;
    const fit = Math.floor(left / cost / pack) * pack;
    left -= fit * cost;
    return { ...r, suggested: Math.max(0, fit) };
  });
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
