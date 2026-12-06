/**
 * Profit & loss — pure math. The ONE place the statement lines, ad-tax rule and
 * margins are worked out (unit-tested in pnl-math.spec.ts). The service only
 * gathers numbers; it never adds or subtracts lines itself.
 */

export const AD_PLATFORMS = ['meta', 'google', 'tiktok', 'snap'] as const;
export type AdPlatform = (typeof AD_PLATFORMS)[number];

/** One rate step: from month `from` (YYYY-MM) onward the cost is `rate` per shipped parcel. */
export interface PerOrderRate { from: string; rate: number }
/** An expense category counted per shipped parcel instead of by the bills entered. */
export interface PerOrderCost { categoryId: number; rates: PerOrderRate[] }

export interface PnlSettings {
  adTax: { enabled: boolean; rates: Record<AdPlatform, number> };
  /** Categories (e.g. Packaging) counted as rate × shipped parcels in Profit; their bills show in the Cash view only. */
  perOrderCosts: PerOrderCost[];
}

export const DEFAULT_PNL_SETTINGS: PnlSettings = {
  adTax: { enabled: true, rates: { meta: 16, google: 16, tiktok: 16, snap: 16 } },
  perOrderCosts: [],
};

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function resolvePerOrder(raw: unknown): PerOrderCost[] {
  if (!Array.isArray(raw)) return [];
  const out: PerOrderCost[] = [];
  const seen = new Set<number>();
  for (const e of raw.slice(0, 20)) {
    const o = e && typeof e === 'object' ? (e as Record<string, unknown>) : {};
    const id = Number(o.categoryId);
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    const byMonth = new Map<string, number>();
    for (const r of Array.isArray(o.rates) ? o.rates.slice(0, 48) : []) {
      const x = r && typeof r === 'object' ? (r as Record<string, unknown>) : {};
      const from = typeof x.from === 'string' ? x.from.slice(0, 7) : '';
      const rate = Number(x.rate);
      if (!MONTH.test(from) || !Number.isFinite(rate) || rate < 0) continue;
      byMonth.set(from, Math.min(1e7, Math.round(rate * 100) / 100));
    }
    const rates = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-24).map(([from, rate]) => ({ from, rate }));
    if (!rates.length) continue;
    seen.add(id);
    out.push({ categoryId: id, rates });
  }
  return out;
}

const clampRate = (v: unknown, fb: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fb;
  return Math.min(100, Math.max(0, Math.round(n * 100) / 100));
};

/** The ONE reader of companies.pnl_settings (merges a partial/legacy blob over the defaults). */
export function resolvePnlSettings(raw: unknown): PnlSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const t = o.adTax && typeof o.adTax === 'object' ? (o.adTax as Record<string, unknown>) : {};
  const r = t.rates && typeof t.rates === 'object' ? (t.rates as Record<string, unknown>) : {};
  const d = DEFAULT_PNL_SETTINGS.adTax;
  return {
    adTax: {
      enabled: typeof t.enabled === 'boolean' ? t.enabled : d.enabled,
      rates: {
        meta: clampRate(r.meta, d.rates.meta),
        google: clampRate(r.google, d.rates.google),
        tiktok: clampRate(r.tiktok, d.rates.tiktok),
        snap: clampRate(r.snap, d.rates.snap),
      },
    },
    perOrderCosts: resolvePerOrder(o.perOrderCosts),
  };
}

/** The per-parcel rate of a category for `month` (latest step with from <= month), or null = counted by bills. */
export function perOrderRate(s: PnlSettings, categoryId: number, month: string): number | null {
  const c = s.perOrderCosts.find((x) => x.categoryId === categoryId);
  if (!c) return null;
  let rate: number | null = null;
  for (const r of c.rates) if (r.from <= month) rate = r.rate;
  return rate;
}

export interface ExpenseCategoryTotal { id: number; name: string; amount: number }
export interface PerOrderDetail { categoryId: number; category: string; rate: number; parcels: number; amount: number; bills: number }

/**
 * Operating expenses by category for Profit. A category on a per-order rate for
 * `month` is charged rate × shipped parcels; the bills entered for it are left
 * out here (they still show in the Cash view when paid).
 */
export function applyPerOrderCosts(
  cats: ExpenseCategoryTotal[],
  shippedParcels: number,
  s: PnlSettings,
  month: string,
  names: Record<number, string> = {},
): { byCategory: Record<string, number>; perOrder: PerOrderDetail[] } {
  const byCategory: Record<string, number> = {};
  const perOrder: PerOrderDetail[] = [];
  const handled = new Set<number>();
  for (const c of s.perOrderCosts) {
    const rate = perOrderRate(s, c.categoryId, month);
    if (rate == null) continue;
    handled.add(c.categoryId);
    const hit = cats.find((x) => x.id === c.categoryId);
    const name = hit?.name ?? names[c.categoryId] ?? `Category ${c.categoryId}`;
    const amount = r2(rate * Math.max(0, shippedParcels));
    perOrder.push({ categoryId: c.categoryId, category: name, rate, parcels: shippedParcels, amount, bills: r2(hit?.amount ?? 0) });
    if (amount > 0) byCategory[name] = r2((byCategory[name] ?? 0) + amount);
  }
  for (const c of cats) {
    if (handled.has(c.id)) continue;
    byCategory[c.name] = r2((byCategory[c.name] ?? 0) + c.amount);
  }
  return { byCategory, perOrder };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Tax on ad spend per platform = spend × that platform's %. 0 when switched off. */
export function adTax(spend: Partial<Record<string, number>>, s: PnlSettings): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [p, v] of Object.entries(spend)) {
    const rate = s.adTax.enabled ? (s.adTax.rates[p as AdPlatform] ?? 0) : 0;
    out[p] = r2((v ?? 0) * (rate / 100));
  }
  return out;
}

const sum = (o: Record<string, number> | undefined | null) => Object.values(o ?? {}).reduce((a, b) => a + (b || 0), 0);

/** Everything the statement needs for ONE period (all amounts in the tenant currency). */
export interface PnlInputs {
  /** Shipped this period, after discount. */
  shippedNet: number;
  discounts: number;
  shippedOrders: number;
  /** Returns physically received this period (same value as the Returns-received sheet). */
  returnsReceived: number;
  returnsParcels: number;
  /** Item cost of what shipped. */
  cogsShipped: number;
  /** Item cost of the returns received (stock back on the shelf). */
  cogsReturned: number;
  unitsNoCost: number;
  adSpend: Record<string, number>;
  delivery: number;
  deliveryStatements: number;
  paymentFees: number;
  payroll: number;
  payrollApproved: boolean;
  /** Operating expenses by category name. */
  expenses: Record<string, number>;
  /**
   * "Shipped + unfulfilled" view only: orders placed this period that are not
   * cancelled and not handed to a courier yet, counted as if they ship. A
   * projection — the same orders count again in the month they really ship.
   */
  unfulfilled?: { orders: number; net: number; discounts: number; cogs: number } | null;
}

export type PnlLineKey =
  | 'shipped_gross' | 'unfulfilled_gross' | 'sales_total' | 'discounts' | 'shipped_net' | 'returns' | 'net_sales' | 'cogs' | 'gross_profit'
  | 'ad_spend' | 'ad_tax' | 'delivery' | 'payment_fees' | 'contribution' | 'payroll' | 'expenses' | 'net_profit';

export interface PnlLine {
  key: PnlLineKey;
  label: string;
  amount: number;
  /** % of net sales (null when net sales is 0). */
  pct: number | null;
  kind: 'revenue' | 'deduction' | 'cost' | 'subtotal' | 'total';
  /** Sub-amounts shown under the line (platforms, categories). */
  parts?: Record<string, number>;
}

export interface PnlStatement {
  lines: PnlLine[];
  netSales: number;
  grossProfit: number;
  contribution: number;
  netProfit: number;
  totalCosts: number;
  margins: { gross: number | null; contribution: number | null; net: number | null };
}

export function buildPnl(i: PnlInputs, s: PnlSettings): PnlStatement {
  const u = i.unfulfilled ?? null;
  const uNet = u ? u.net : 0;
  const uDisc = u ? u.discounts : 0;
  const netSales = r2(i.shippedNet + uNet - i.returnsReceived);
  const cogs = r2(Math.max(0, i.cogsShipped + (u ? u.cogs : 0) - i.cogsReturned));
  const grossProfit = r2(netSales - cogs);
  const ads = r2(sum(i.adSpend));
  const taxBy = adTax(i.adSpend, s);
  const tax = r2(sum(taxBy));
  const contribution = r2(grossProfit - ads - tax - i.delivery - i.paymentFees);
  const opex = r2(sum(i.expenses));
  const netProfit = r2(contribution - i.payroll - opex);
  const pct = (a: number) => (netSales > 0 ? Math.round((a / netSales) * 1000) / 10 : null);
  const L = (key: PnlLineKey, label: string, amount: number, kind: PnlLine['kind'], parts?: Record<string, number>): PnlLine =>
    ({ key, label, amount: r2(amount), pct: pct(amount), kind, ...(parts ? { parts } : {}) });

  const lines: PnlLine[] = [
    L('shipped_gross', 'Shipped sales', i.shippedNet + i.discounts, 'revenue'),
    ...(u
      ? [
          L('unfulfilled_gross', 'Unfulfilled orders', u.net + u.discounts, 'revenue'),
          L('sales_total', 'Sales incl. unfulfilled', i.shippedNet + i.discounts + u.net + u.discounts, 'subtotal'),
        ]
      : []),
    L('discounts', 'Discounts', i.discounts + uDisc, 'deduction', u ? { Shipped: r2(i.discounts), Unfulfilled: r2(uDisc) } : undefined),
    L('returns', 'Returns received', i.returnsReceived, 'deduction'),
    L('net_sales', 'Net sales', netSales, 'subtotal'),
    L('cogs', 'Product cost (COGS)', cogs, 'cost'),
    L('gross_profit', 'Gross profit', grossProfit, 'subtotal'),
    L('ad_spend', 'Ad spend', ads, 'cost', i.adSpend),
    L('ad_tax', 'Tax on ad spend', tax, 'cost', taxBy),
    L('delivery', 'Delivery charges', i.delivery, 'cost'),
    L('payment_fees', 'Payment fees', i.paymentFees, 'cost'),
    L('contribution', 'Contribution profit', contribution, 'subtotal'),
    L('payroll', 'Payroll', i.payroll, 'cost'),
    L('expenses', 'Operating expenses', opex, 'cost', i.expenses),
    L('net_profit', 'Net profit', netProfit, 'total'),
  ];
  return {
    lines,
    netSales,
    grossProfit,
    contribution,
    netProfit,
    totalCosts: r2(ads + tax + i.delivery + i.paymentFees + i.payroll + opex),
    margins: { gross: pct(grossProfit), contribution: pct(contribution), net: pct(netProfit) },
  };
}

/** % change a → b (null when the base is 0). */
export function change(prev: number, cur: number): number | null {
  if (!prev) return null;
  return Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10;
}

/** Month 'YYYY-MM' → previous month. */
export function prevMonth(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 2, 1));
  return d.toISOString().slice(0, 7);
}

/** The months a recurring expense still owes up to `upTo` (inclusive), starting after `last`. */
export function dueMonths(opts: { startsOn: string; endsOn?: string | null; last?: string | null; upTo: string }): string[] {
  const start = opts.startsOn.slice(0, 7);
  const end = opts.endsOn ? opts.endsOn.slice(0, 7) : null;
  let m = opts.last && opts.last >= start ? nextMonth(opts.last) : start;
  const out: string[] = [];
  while (m <= opts.upTo && (!end || m <= end) && out.length < 24) {
    out.push(m);
    m = nextMonth(m);
  }
  return out;
}

export function nextMonth(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
}

/** Day `dom` of month `m`, clamped to the month's length (31 → 30 Nov). */
export function dayInMonth(m: string, dom: number): string {
  const [y, mo] = m.split('-').map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const d = Math.min(Math.max(1, Math.round(dom)), last);
  return `${m}-${String(d).padStart(2, '0')}`;
}
