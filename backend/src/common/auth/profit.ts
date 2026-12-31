/**
 * Who may see product cost and profit inside Growth, and the ONE filter that
 * takes those numbers out of an answer. Pure, unit-tested (profit.spec.ts).
 *
 * The performance marketer sees sales, ad spend, ROAS, returns and break-even
 * ROAS, but not cost of goods, courier/payment costs or profit. The owner can
 * add the `growth.profit` right to one person. Every other role that reaches
 * Growth (owner, admin, manager) keeps the full picture.
 */

/** Metric ids (Growth catalogue + Explore) that show cost or profit. */
export const PROFIT_METRICS: ReadonlySet<string> = new Set([
  'cogs', 'cogsExp', 'shipping', 'fees', 'grossProfit', 'grossMargin', 'netProfit', 'netMargin',
  'expectedProfit', 'contributionProfit', 'adProfit',
]);

/** Waterfall steps after "Net sales" that show cost or profit. */
const PROFIT_STEPS: ReadonlySet<string> = new Set(['COGS', 'Gross profit', 'Shipping', 'Payment fees', 'Contribution profit']);

export const PROFIT_REFUSED = 'Cost and profit are not part of your role. Use sales, spend, ROAS, orders or returns instead.';

export interface ProfitViewer {
  role?: string | null;
  access?: { permissions: readonly string[] } | null;
}

export function hidesProfit(u: ProfitViewer | null | undefined): boolean {
  return u?.role === 'marketer' && !u.access?.permissions.includes('growth.profit');
}

const isPlain = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

/** A metric definition / table column, or a waterfall step, that must go. */
function isProfitItem(v: unknown): boolean {
  if (!isPlain(v)) return false;
  if (typeof v.id === 'string' && PROFIT_METRICS.has(v.id) && ('format' in v || 'formula' in v)) return true;
  return typeof v.label === 'string' && PROFIT_STEPS.has(v.label) && (v.kind === 'delta' || v.kind === 'total');
}

/** A copy of `v` without cost or profit numbers. Never changes `v` (answers are cached and shared). */
export function stripProfit<T>(v: T): T {
  if (Array.isArray(v)) return v.filter((x) => !isProfitItem(x)).map((x) => stripProfit(x)) as unknown as T;
  if (!isPlain(v)) return v; // dates, decimals, primitives
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if (!PROFIT_METRICS.has(k)) out[k] = stripProfit(x);
  return out as T;
}

/** Does a query, rule or playbook ask for cost or profit (as a column, a condition or the sort)? */
export function usesProfit(spec: unknown): boolean {
  if (Array.isArray(spec)) return spec.some((x) => (typeof x === 'string' ? false : usesProfit(x)));
  if (!isPlain(spec)) return false;
  return Object.entries(spec).some(([k, x]) => {
    if (k === 'metric' && typeof x === 'string') return PROFIT_METRICS.has(x);
    if (k === 'metrics' && Array.isArray(x)) return x.some((m) => PROFIT_METRICS.has(String(m)));
    if (k === 'columns' && Array.isArray(x)) return x.some(isProfitItem);
    return usesProfit(x);
  });
}
