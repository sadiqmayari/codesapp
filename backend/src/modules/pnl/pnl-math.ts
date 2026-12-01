/**
 * Profit & loss — pure math. The ONE place the statement lines, ad-tax rule and
 * margins are worked out (unit-tested in pnl-math.spec.ts). The service only
 * gathers numbers; it never adds or subtracts lines itself.
 */

export const AD_PLATFORMS = ['meta', 'google', 'tiktok', 'snap'] as const;
export type AdPlatform = (typeof AD_PLATFORMS)[number];

export interface PnlSettings {
  adTax: { enabled: boolean; rates: Record<AdPlatform, number> };
}

export const DEFAULT_PNL_SETTINGS: PnlSettings = {
  adTax: { enabled: true, rates: { meta: 16, google: 16, tiktok: 16, snap: 16 } },
};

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
  };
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
}

export type PnlLineKey =
  | 'shipped_gross' | 'discounts' | 'shipped_net' | 'returns' | 'net_sales' | 'cogs' | 'gross_profit'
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
  const netSales = r2(i.shippedNet - i.returnsReceived);
  const cogs = r2(Math.max(0, i.cogsShipped - i.cogsReturned));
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
    L('discounts', 'Discounts', i.discounts, 'deduction'),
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
