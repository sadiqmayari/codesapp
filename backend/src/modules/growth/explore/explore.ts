/**
 * Growth Explore — ONE flexible, safe query engine for "any metric × any
 * breakdown × any period" (Ask Growth's `explore` tool + POST /growth/explore).
 *
 * PURE module (unit-tested `explore.spec.ts`): the caller hands it a spec, it
 * returns per-source SQL (whitelisted columns only, every value a bound param,
 * company always fixed) and then merges the rows + computes the formulas.
 *
 * Three sources:
 *   orders     = growth_order_facts (the ONE per-order definition of sales)
 *   ads        = ad_insights_daily (spend + platform metrics)
 *   attributed = growth_attribution JOIN growth_order_facts (credited orders per
 *                channel / campaign / ad set / ad under a model + window; the
 *                join gives lifecycle, city, courier… so "returns by creative" works)
 *
 * A breakdown must exist in every source the requested metrics need, else the
 * spec is refused with a plain message (no silent wrong numbers).
 */
import { isoWeek } from '../growth.util';

export type Source = 'orders' | 'ads' | 'attributed';

// ── dimensions ───────────────────────────────────────────────────────────────
export const TIME_DIMS = ['day', 'week', 'month', 'weekday'] as const;
export const ORDER_DIMS = ['city', 'courier', 'payment', 'lifecycle', 'store', 'customer_type'] as const;
export const AD_DIMS = ['platform', 'campaign', 'adset', 'ad'] as const;
export const DIMENSIONS = [...TIME_DIMS, ...ORDER_DIMS, 'channel', ...AD_DIMS, 'account'] as const;
export type Dim = (typeof DIMENSIONS)[number];

/** SQL column per source for each dimension (null = not available there). Time dims group by the day column. */
const DIM_COL: Record<Dim, Partial<Record<Source, string>>> = {
  day: { orders: 'f.order_date', ads: 'i.date', attributed: 'a.order_date' },
  week: { orders: 'f.order_date', ads: 'i.date', attributed: 'a.order_date' },
  month: { orders: 'f.order_date', ads: 'i.date', attributed: 'a.order_date' },
  weekday: { orders: 'f.order_date', ads: 'i.date', attributed: 'a.order_date' },
  city: { orders: 'f.city', attributed: 'f.city' },
  courier: { orders: 'f.courier', attributed: 'f.courier' },
  payment: { orders: 'f.payment', attributed: 'f.payment' },
  lifecycle: { orders: 'f.lifecycle', attributed: 'f.lifecycle' },
  store: { orders: 'f.store_id', attributed: 'f.store_id' },
  customer_type: { orders: 'f.is_new', attributed: 'f.is_new' },
  channel: { attributed: 'a.channel' },
  platform: { ads: 'i.platform', attributed: 'a.platform' },
  campaign: { ads: 'i.campaign_id', attributed: 'a.campaign_id' },
  adset: { ads: 'i.adset_id', attributed: 'a.adset_id' },
  ad: { ads: 'i.ad_id', attributed: 'a.ad_id' },
  account: { ads: 'i.account_id' },
};

export const DIM_LABEL: Record<Dim, string> = {
  day: 'Day', week: 'Week', month: 'Month', weekday: 'Weekday', city: 'City', courier: 'Courier', payment: 'Payment',
  lifecycle: 'Order status', store: 'Store', customer_type: 'Customer', channel: 'Channel', platform: 'Platform',
  campaign: 'Campaign', adset: 'Ad set', ad: 'Ad', account: 'Ad account',
};

const isTime = (d: Dim) => (TIME_DIMS as readonly string[]).includes(d);

// ── base aggregates (SQL) ────────────────────────────────────────────────────
const KEPT_F = "f.lifecycle NOT IN ('cancelled','rto')";
const BASE: Record<Source, Record<string, string>> = {
  orders: {
    placed: 'COUNT(*)',
    orders: "SUM(CASE WHEN f.lifecycle <> 'cancelled' THEN 1 ELSE 0 END)",
    kept: `SUM(CASE WHEN ${KEPT_F} THEN 1 ELSE 0 END)`,
    gross: 'SUM(f.gross)',
    grossNC: "SUM(CASE WHEN f.lifecycle <> 'cancelled' THEN f.gross ELSE 0 END)",
    net: `SUM(CASE WHEN ${KEPT_F} THEN f.net ELSE 0 END)`,
    realized: "SUM(CASE WHEN f.lifecycle = 'delivered' THEN f.net ELSE 0 END)",
    discounts: 'SUM(f.discounts)',
    cogs: `SUM(CASE WHEN ${KEPT_F} THEN f.cogs ELSE 0 END)`,
    units: `SUM(CASE WHEN ${KEPT_F} THEN f.units ELSE 0 END)`,
    ship: 'SUM(f.ship_cost)',
    fees: 'SUM(f.fees)',
    newc: "SUM(CASE WHEN f.lifecycle <> 'cancelled' AND f.is_new = 1 THEN 1 ELSE 0 END)",
    delivered: "SUM(CASE WHEN f.lifecycle = 'delivered' THEN 1 ELSE 0 END)",
    rto: "SUM(CASE WHEN f.lifecycle = 'rto' THEN 1 ELSE 0 END)",
    cancelled: "SUM(CASE WHEN f.lifecycle = 'cancelled' THEN 1 ELSE 0 END)",
    rtoNet: "SUM(CASE WHEN f.lifecycle = 'rto' THEN f.net ELSE 0 END)",
    cancelledNet: "SUM(CASE WHEN f.lifecycle = 'cancelled' THEN f.net ELSE 0 END)",
  },
  ads: {
    spend: 'SUM(i.spend_base)',
    impressions: 'SUM(i.impressions)',
    reach: 'SUM(i.reach)',
    clicks: 'SUM(i.clicks)',
    linkClicks: 'SUM(i.link_clicks)',
    video3s: 'SUM(i.video_3s)',
    thruplay: 'SUM(i.thruplay)',
    addToCart: 'SUM(i.add_to_cart)',
    checkouts: 'SUM(i.checkouts)',
    platformPurchases: 'SUM(i.purchases)',
    platformValue: 'SUM(i.purchase_value_base)',
    messages: 'SUM(i.messaging_started)',
  },
  attributed: {
    orders: "SUM(CASE WHEN f.lifecycle <> 'cancelled' THEN a.credit ELSE 0 END)",
    kept: `SUM(CASE WHEN ${KEPT_F} THEN a.credit ELSE 0 END)`,
    net: `SUM(CASE WHEN ${KEPT_F} THEN a.net ELSE 0 END)`,
    realized: 'SUM(a.delivered)',
    newc: "SUM(CASE WHEN f.lifecycle <> 'cancelled' AND a.is_new = 1 THEN a.credit ELSE 0 END)",
    delivered: "SUM(CASE WHEN f.lifecycle = 'delivered' THEN a.credit ELSE 0 END)",
    rto: "SUM(CASE WHEN f.lifecycle = 'rto' THEN a.credit ELSE 0 END)",
    rtoNet: "SUM(CASE WHEN f.lifecycle = 'rto' THEN a.net ELSE 0 END)",
    cogs: `SUM(CASE WHEN ${KEPT_F} THEN f.cogs * a.credit ELSE 0 END)`,
    ship: 'SUM(f.ship_cost * a.credit)',
    fees: 'SUM(f.fees * a.credit)',
  },
};

const PREFIX: Record<Source, string> = { orders: 'o', ads: 'i', attributed: 't' };

// ── metrics ──────────────────────────────────────────────────────────────────
type B = Record<string, number>;
export type Format = 'money' | 'count' | 'ratio' | 'pct';
interface MetricDef {
  label: string;
  format: Format;
  needs: Source[];
  calc: (b: B) => number | null;
  /** true = lower is better (sorting hint for the UI/AI). */
  lowerBetter?: boolean;
  desc: string;
}
const dv = (a: number, b: number) => (b > 0 ? a / b : null);
const pc = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);

export const METRICS_X: Record<string, MetricDef> = {
  // orders (store-wide, by order date)
  gross: { label: 'Gross sales', format: 'money', needs: ['orders'], calc: (b) => b['o.gross'], desc: 'Every order placed, before discounts' },
  net: { label: 'Net sales', format: 'money', needs: ['orders'], calc: (b) => b['o.net'], desc: 'Gross − discounts − cancelled − returned' },
  realized: { label: 'Delivered sales', format: 'money', needs: ['orders'], calc: (b) => b['o.realized'], desc: 'Net of orders already delivered' },
  discounts: { label: 'Discounts', format: 'money', needs: ['orders'], calc: (b) => b['o.discounts'], desc: 'Discounts given' },
  orders: { label: 'Orders', format: 'count', needs: ['orders'], calc: (b) => b['o.orders'], desc: 'Orders placed, not cancelled' },
  placed: { label: 'Orders placed', format: 'count', needs: ['orders'], calc: (b) => b['o.placed'], desc: 'Every order incl. cancelled' },
  keptOrders: { label: 'Kept orders', format: 'count', needs: ['orders'], calc: (b) => b['o.kept'], desc: 'Not cancelled, not returned' },
  deliveredOrders: { label: 'Delivered orders', format: 'count', needs: ['orders'], calc: (b) => b['o.delivered'], desc: 'Delivered' },
  returnedOrders: { label: 'Returned orders', format: 'count', needs: ['orders'], calc: (b) => b['o.rto'], desc: 'Returned (RTO)', lowerBetter: true },
  cancelledOrders: { label: 'Cancelled orders', format: 'count', needs: ['orders'], calc: (b) => b['o.cancelled'], desc: 'Cancelled before shipping', lowerBetter: true },
  returnedValue: { label: 'Returned value', format: 'money', needs: ['orders'], calc: (b) => b['o.rtoNet'], desc: 'Net value of returned orders', lowerBetter: true },
  cancelledValue: { label: 'Cancelled value', format: 'money', needs: ['orders'], calc: (b) => b['o.cancelledNet'], desc: 'Net value of cancelled orders', lowerBetter: true },
  returnRate: { label: 'Return rate', format: 'pct', needs: ['orders'], calc: (b) => pc(b['o.rto'], b['o.delivered'] + b['o.rto']), desc: 'Returned ÷ (delivered + returned)', lowerBetter: true },
  cancelRate: { label: 'Cancel rate', format: 'pct', needs: ['orders'], calc: (b) => pc(b['o.cancelled'], b['o.placed']), desc: 'Cancelled ÷ placed', lowerBetter: true },
  aov: { label: 'Average order value', format: 'money', needs: ['orders'], calc: (b) => dv(b['o.grossNC'], b['o.orders']), desc: 'Gross of non-cancelled orders ÷ orders' },
  units: { label: 'Units sold', format: 'count', needs: ['orders'], calc: (b) => b['o.units'], desc: 'Units in kept orders' },
  newCustomers: { label: 'New customers', format: 'count', needs: ['orders'], calc: (b) => b['o.newc'], desc: 'First-time buyers' },
  cogs: { label: 'Product cost', format: 'money', needs: ['orders'], calc: (b) => b['o.cogs'], desc: 'Cost of goods in kept orders' },
  shipping: { label: 'Shipping cost', format: 'money', needs: ['orders'], calc: (b) => b['o.ship'], desc: 'Courier charges', lowerBetter: true },
  fees: { label: 'Payment fees', format: 'money', needs: ['orders'], calc: (b) => b['o.fees'], desc: 'Gateway fees', lowerBetter: true },
  grossProfit: { label: 'Gross profit', format: 'money', needs: ['orders'], calc: (b) => b['o.net'] - b['o.cogs'], desc: 'Net − product cost' },
  grossMargin: { label: 'Gross margin', format: 'pct', needs: ['orders'], calc: (b) => pc(b['o.net'] - b['o.cogs'], b['o.net']), desc: 'Gross profit ÷ net' },
  // ads (platform-reported delivery)
  spend: { label: 'Ad spend', format: 'money', needs: ['ads'], calc: (b) => b['i.spend'], desc: 'Ad spend in store currency' },
  impressions: { label: 'Impressions', format: 'count', needs: ['ads'], calc: (b) => b['i.impressions'], desc: 'Impressions' },
  reach: { label: 'Reach', format: 'count', needs: ['ads'], calc: (b) => b['i.reach'], desc: 'Reach (summed across rows — approximate)' },
  clicks: { label: 'Clicks', format: 'count', needs: ['ads'], calc: (b) => b['i.clicks'], desc: 'All clicks' },
  linkClicks: { label: 'Link clicks', format: 'count', needs: ['ads'], calc: (b) => b['i.linkClicks'], desc: 'Link clicks' },
  ctr: { label: 'Link CTR', format: 'pct', needs: ['ads'], calc: (b) => pc(b['i.linkClicks'], b['i.impressions']), desc: 'Link clicks ÷ impressions' },
  cpm: { label: 'CPM', format: 'money', needs: ['ads'], calc: (b) => (b['i.impressions'] > 0 ? (b['i.spend'] / b['i.impressions']) * 1000 : null), desc: 'Cost per 1,000 impressions', lowerBetter: true },
  cpc: { label: 'Cost per link click', format: 'money', needs: ['ads'], calc: (b) => dv(b['i.spend'], b['i.linkClicks']), desc: 'Spend ÷ link clicks', lowerBetter: true },
  frequency: { label: 'Frequency', format: 'ratio', needs: ['ads'], calc: (b) => dv(b['i.impressions'], b['i.reach']), desc: 'Impressions ÷ reach (approximate)' },
  hookRate: { label: 'Hook rate', format: 'pct', needs: ['ads'], calc: (b) => pc(b['i.video3s'], b['i.impressions']), desc: '3-second video views ÷ impressions' },
  holdRate: { label: 'Hold rate', format: 'pct', needs: ['ads'], calc: (b) => pc(b['i.thruplay'], b['i.video3s']), desc: 'ThruPlays ÷ 3-second views' },
  addToCart: { label: 'Add to carts', format: 'count', needs: ['ads'], calc: (b) => b['i.addToCart'], desc: 'Platform-reported add to carts' },
  checkouts: { label: 'Checkouts', format: 'count', needs: ['ads'], calc: (b) => b['i.checkouts'], desc: 'Platform-reported checkouts' },
  messages: { label: 'Chats started', format: 'count', needs: ['ads'], calc: (b) => b['i.messages'], desc: 'WhatsApp / Messenger conversations started' },
  costPerChat: { label: 'Cost per chat', format: 'money', needs: ['ads'], calc: (b) => dv(b['i.spend'], b['i.messages']), desc: 'Spend ÷ chats started', lowerBetter: true },
  platformPurchases: { label: 'Platform purchases', format: 'count', needs: ['ads'], calc: (b) => b['i.platformPurchases'], desc: 'Purchases the ad platform reports (placed, incl. later returns)' },
  platformRoas: { label: 'Platform ROAS', format: 'ratio', needs: ['ads'], calc: (b) => dv(b['i.platformValue'], b['i.spend']), desc: 'What the ad platform reports ÷ spend' },
  platformCpa: { label: 'Platform CPA', format: 'money', needs: ['ads'], calc: (b) => dv(b['i.spend'], b['i.platformPurchases']), desc: 'Spend ÷ platform purchases', lowerBetter: true },
  // blended (store net vs total spend — same period, same filters)
  blendedRoas: { label: 'Blended ROAS', format: 'ratio', needs: ['orders', 'ads'], calc: (b) => dv(b['o.net'], b['i.spend']), desc: 'All net sales ÷ all ad spend' },
  mer: { label: 'Ad spend % of gross', format: 'pct', needs: ['orders', 'ads'], calc: (b) => pc(b['i.spend'], b['o.gross']), desc: 'Spend ÷ gross sales', lowerBetter: true },
  ncac: { label: 'Cost per new customer', format: 'money', needs: ['orders', 'ads'], calc: (b) => dv(b['i.spend'], b['o.newc']), desc: 'Spend ÷ new customers', lowerBetter: true },
  contributionProfit: {
    label: 'Contribution profit', format: 'money', needs: ['orders', 'ads'],
    calc: (b) => b['o.net'] - b['o.cogs'] - b['o.ship'] - b['o.fees'] - b['i.spend'], desc: 'Net − product − shipping − fees − ad spend',
  },
  // attributed (orders credited to channel / campaign / ad set / ad)
  attrOrders: { label: 'Attributed orders', format: 'count', needs: ['attributed'], calc: (b) => b['t.orders'], desc: 'Orders credited (not cancelled)' },
  attrNet: { label: 'Attributed net sales', format: 'money', needs: ['attributed'], calc: (b) => b['t.net'], desc: 'Net of credited orders, after cancellations and returns' },
  attrDelivered: { label: 'Attributed delivered sales', format: 'money', needs: ['attributed'], calc: (b) => b['t.realized'], desc: 'Net of credited orders already delivered' },
  attrReturns: { label: 'Attributed returns', format: 'count', needs: ['attributed'], calc: (b) => b['t.rto'], desc: 'Credited orders that came back', lowerBetter: true },
  attrReturnRate: { label: 'Attributed return rate', format: 'pct', needs: ['attributed'], calc: (b) => pc(b['t.rto'], b['t.delivered'] + b['t.rto']), desc: 'Returned ÷ (delivered + returned), credited orders', lowerBetter: true },
  attrNewCustomers: { label: 'Attributed new customers', format: 'count', needs: ['attributed'], calc: (b) => b['t.newc'], desc: 'First-time buyers credited' },
  roas: { label: 'ROAS (net)', format: 'ratio', needs: ['attributed', 'ads'], calc: (b) => dv(b['t.net'], b['i.spend']), desc: 'Attributed net sales ÷ spend — the real return after cancellations and returns' },
  deliveredRoas: { label: 'Delivered ROAS', format: 'ratio', needs: ['attributed', 'ads'], calc: (b) => dv(b['t.realized'], b['i.spend']), desc: 'Delivered attributed sales ÷ spend' },
  cpa: { label: 'Cost per order', format: 'money', needs: ['attributed', 'ads'], calc: (b) => dv(b['i.spend'], b['t.orders']), desc: 'Spend ÷ attributed orders', lowerBetter: true },
  costPerKeptOrder: { label: 'Cost per kept order', format: 'money', needs: ['attributed', 'ads'], calc: (b) => dv(b['i.spend'], b['t.kept']), desc: 'Spend ÷ attributed orders not cancelled or returned', lowerBetter: true },
  adProfit: {
    label: 'Ad profit', format: 'money', needs: ['attributed', 'ads'],
    calc: (b) => b['t.net'] - b['t.cogs'] - b['t.ship'] - b['t.fees'] - b['i.spend'], desc: 'Attributed net − product − shipping − fees − spend',
  },
};

export const METRIC_IDS = Object.keys(METRICS_X);

// ── spec ─────────────────────────────────────────────────────────────────────
export interface ExploreFilter {
  dim: Dim;
  /** Values to keep (ids for campaign/adset/ad/account/store, text for the rest). */
  values: string[];
  exclude?: boolean;
}
export interface ExploreHaving {
  metric: string;
  op: '>' | '>=' | '<' | '<=';
  value: number;
}
export interface ExploreSpec {
  from: string;
  to: string;
  metrics: string[];
  by?: Dim[];
  filters?: ExploreFilter[];
  having?: ExploreHaving[];
  sort?: { metric: string; dir?: 'asc' | 'desc' };
  limit?: number;
  storeId?: number;
  model?: string;
  win?: number;
  compare?: 'prev' | 'none';
}

export const MODELS_X = ['first', 'last', 'last_non_direct', 'linear', 'position', 'time_decay'] as const;
export const WINDOWS_X = [1, 7, 28] as const;
export const MAX_ROWS = 200;
export const SQL_ROW_CAP = 20_000;

export class ExploreError extends Error {}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Validate + normalise. Throws ExploreError with a plain message. */
export function normalizeSpec(raw: Partial<ExploreSpec>): ExploreSpec & { by: Dim[]; filters: ExploreFilter[]; having: ExploreHaving[]; limit: number; model: string; win: number } {
  const from = String(raw.from ?? '');
  const to = String(raw.to ?? '');
  if (!DAY.test(from) || !DAY.test(to)) throw new ExploreError('from/to must be YYYY-MM-DD');
  if (from > to) throw new ExploreError('`from` must be on or before `to`');
  if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 731) throw new ExploreError('The range cannot exceed 2 years');
  const metrics = [...new Set((raw.metrics ?? []).map(String))];
  if (!metrics.length) throw new ExploreError('Pick at least one metric');
  if (metrics.length > 12) throw new ExploreError('At most 12 metrics per question');
  const bad = metrics.filter((m) => !METRICS_X[m]);
  if (bad.length) throw new ExploreError(`Unknown metric: ${bad.join(', ')}. Known: ${METRIC_IDS.join(', ')}`);
  const by = [...new Set((raw.by ?? []).map(String))] as Dim[];
  if (by.length > 3) throw new ExploreError('At most 3 breakdowns');
  const badDim = by.filter((d) => !(DIMENSIONS as readonly string[]).includes(d));
  if (badDim.length) throw new ExploreError(`Unknown breakdown: ${badDim.join(', ')}. Known: ${DIMENSIONS.join(', ')}`);
  if (by.filter(isTime).length > 1) throw new ExploreError('Use only one time breakdown (day, week, month or weekday)');
  const filters = (raw.filters ?? []).slice(0, 8).map((f) => {
    const dim = String(f?.dim) as Dim;
    if (!(DIMENSIONS as readonly string[]).includes(dim) || isTime(dim)) throw new ExploreError(`Can't filter on "${String(f?.dim)}"`);
    const values = [...new Set((Array.isArray(f.values) ? f.values : []).map((v) => String(v).trim().slice(0, 255)).filter(Boolean))].slice(0, 100);
    if (!values.length) throw new ExploreError(`Filter on ${dim} has no values`);
    return { dim, values, exclude: !!f.exclude };
  });
  const having = (raw.having ?? []).slice(0, 5).map((h) => {
    if (!METRICS_X[String(h?.metric)]) throw new ExploreError(`Unknown metric in condition: ${String(h?.metric)}`);
    if (!['>', '>=', '<', '<='].includes(String(h.op))) throw new ExploreError('Condition must use >, >=, < or <=');
    const value = Number(h.value);
    if (!Number.isFinite(value)) throw new ExploreError('Condition needs a number');
    return { metric: String(h.metric), op: h.op, value };
  });
  if (raw.sort && !METRICS_X[String(raw.sort.metric)]) throw new ExploreError(`Unknown sort metric: ${String(raw.sort.metric)}`);
  const model = (MODELS_X as readonly string[]).includes(String(raw.model)) ? String(raw.model) : 'last';
  const win = (WINDOWS_X as readonly number[]).includes(Number(raw.win)) ? Number(raw.win) : 28;
  const limit = Math.min(MAX_ROWS, Math.max(1, Math.floor(Number(raw.limit) || 50)));
  const spec = {
    from, to, metrics, by, filters, having, limit, model, win,
    sort: raw.sort ? { metric: String(raw.sort.metric), dir: raw.sort.dir === 'asc' ? 'asc' as const : 'desc' as const } : undefined,
    storeId: raw.storeId && Number.isInteger(Number(raw.storeId)) ? Number(raw.storeId) : undefined,
    compare: raw.compare === 'prev' ? 'prev' as const : 'none' as const,
  };
  const need = sourcesFor(spec);
  for (const d of [...by, ...filters.map((f) => f.dim)]) {
    const missing = need.filter((s) => !DIM_COL[d][s]);
    if (missing.length) {
      const blockers = allMetrics(spec).filter((m) => METRICS_X[m].needs.some((s) => missing.includes(s)));
      throw new ExploreError(
        `"${DIM_LABEL[d]}" can't be used with ${blockers.map((m) => METRICS_X[m].label).join(', ')}. ` +
          (missing.includes('orders') ? 'Use the attributed metrics (attrNet, roas, attrOrders…) to split orders by ad, campaign or channel.' : '') +
          (missing.includes('ads') && !missing.includes('orders') ? 'Ad spend has no city/courier/payment — only ads metrics by platform/campaign/ad set/ad.' : ''),
      );
    }
  }
  return spec;
}

function allMetrics(s: Pick<ExploreSpec, 'metrics' | 'having' | 'sort'>): string[] {
  return [...new Set([...s.metrics, ...(s.having ?? []).map((h) => h.metric), ...(s.sort ? [s.sort.metric] : [])])];
}

export function sourcesFor(s: Pick<ExploreSpec, 'metrics' | 'having' | 'sort'>): Source[] {
  const set = new Set<Source>();
  for (const m of allMetrics(s)) for (const src of METRICS_X[m]?.needs ?? []) set.add(src);
  return (['orders', 'ads', 'attributed'] as Source[]).filter((x) => set.has(x));
}

// ── SQL ──────────────────────────────────────────────────────────────────────
export type ParamType = 'Int32' | 'Float64' | 'String' | 'Date';
export interface BuiltQuery {
  source: Source;
  sql: string;
  params: Record<string, [ParamType, string | number]>;
}

/**
 * One query per source. `accountIds` = ad accounts that count for the store
 * filter (null = all). Campaign/ad set/ad filter values must already be
 * external ids (the service resolves names).
 */
export function buildQueries(
  companyId: number,
  spec: ReturnType<typeof normalizeSpec>,
  range: { from: string; to: string },
  accountIds: number[] | null,
): BuiltQuery[] {
  const out: BuiltQuery[] = [];
  for (const source of sourcesFor(spec)) {
    const params: BuiltQuery['params'] = { co: ['Int32', companyId], from: ['Date', range.from], to: ['Date', range.to] };
    const where: string[] = [];
    let from = '';
    if (source === 'orders') {
      from = 'growth_order_facts f';
      where.push('f.company_id = :co', 'f.order_date >= :from', 'f.order_date <= :to');
      if (spec.storeId) {
        params.store = ['Int32', spec.storeId];
        where.push('f.store_id = :store');
      }
    } else if (source === 'ads') {
      from = 'ad_insights_daily i';
      where.push('i.company_id = :co', 'i.date >= :from', 'i.date <= :to');
      if (accountIds) where.push(accountIds.length ? `i.account_id IN (${accountIds.map((n) => Math.trunc(n)).join(',')})` : '1 = 0');
    } else {
      from = 'growth_attribution a JOIN growth_order_facts f ON f.company_id = a.company_id AND f.order_gid = a.order_gid';
      params.model = ['String', spec.model];
      params.win = ['Int32', spec.win];
      where.push('a.company_id = :co', 'a.model = :model', 'a.win = :win', 'a.order_date >= :from', 'a.order_date <= :to');
      if (spec.storeId) {
        params.store = ['Int32', spec.storeId];
        where.push('f.store_id = :store');
      }
    }
    spec.filters.forEach((f, fi) => {
      const col = DIM_COL[f.dim][source]!;
      const names = f.values.map((v, vi) => {
        const k = `f${fi}_${vi}`;
        if (f.dim === 'customer_type') params[k] = ['Int32', /^(new|1|true)$/i.test(v) ? 1 : 0];
        else if (f.dim === 'store' || f.dim === 'account') params[k] = ['Int32', Number(v) || 0];
        else params[k] = ['String', f.dim === 'city' ? v.toLowerCase() : v];
        return `:${k}`;
      });
      where.push(`${col} ${f.exclude ? 'NOT IN' : 'IN'} (${names.join(', ')})`);
    });
    const dims = spec.by.map((d, i) => ({ col: DIM_COL[d][source]!, alias: `d${i}` }));
    const sel = [
      ...dims.map((d) => `${d.col} ${d.alias}`),
      ...Object.entries(BASE[source]).map(([k, expr]) => `${expr} ${k}`),
    ];
    const sql =
      `SELECT ${sel.join(', ')} FROM ${from} WHERE ${where.join(' AND ')}` +
      (dims.length ? ` GROUP BY ${dims.map((d) => d.col).join(', ')}` : '') +
      ` LIMIT ${SQL_ROW_CAP}`;
    out.push({ source, sql, params });
  }
  return out;
}

// ── merge + compute ──────────────────────────────────────────────────────────
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function ymd(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v ?? '').slice(0, 10);
}

/** Bucket a raw dimension cell into its group key. */
export function dimKey(d: Dim, v: unknown): string {
  if (v == null || v === '') return '';
  switch (d) {
    case 'day':
      return ymd(v);
    case 'week':
      return isoWeek(ymd(v));
    case 'month':
      return ymd(v).slice(0, 7);
    case 'weekday': {
      const day = new Date(`${ymd(v)}T00:00:00Z`).getUTCDay();
      return String((day + 6) % 7); // 0 = Monday
    }
    case 'customer_type':
      return Number(v) ? 'new' : 'returning';
    case 'city':
      return String(v).toLowerCase();
    default:
      return String(v);
  }
}

const num = (v: unknown) => {
  if (typeof v === 'bigint') return Number(v);
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

export type RawRows = Partial<Record<Source, Array<Record<string, unknown>>>>;

/** Sum source rows into base aggregates keyed by the bucketed dimension tuple. */
export function mergeRows(spec: Pick<ExploreSpec, 'by'> & { by: Dim[] }, raw: RawRows): Map<string, { keys: string[]; b: B }> {
  const map = new Map<string, { keys: string[]; b: B }>();
  for (const source of Object.keys(raw) as Source[]) {
    const p = PREFIX[source];
    for (const r of raw[source] ?? []) {
      const keys = spec.by.map((d, i) => dimKey(d, r[`d${i}`]));
      const k = JSON.stringify(keys);
      let e = map.get(k);
      if (!e) {
        e = { keys, b: {} };
        map.set(k, e);
      }
      for (const base of Object.keys(BASE[source])) e.b[`${p}.${base}`] = (e.b[`${p}.${base}`] ?? 0) + num(r[base]);
    }
  }
  return map;
}

/** Every base key a metric may read, defaulted to 0 (a source with no row = zero, not missing). */
function filled(b: B): B {
  const out: B = { ...b };
  for (const source of Object.keys(BASE) as Source[]) for (const k of Object.keys(BASE[source])) out[`${PREFIX[source]}.${k}`] ??= 0;
  return out;
}

export function computeMetric(id: string, b: B): number | null {
  const v = METRICS_X[id].calc(filled(b));
  return v == null || !Number.isFinite(v) ? null : Math.round(v * 10_000) / 10_000;
}

export interface ExploreRow {
  keys: string[];
  values: Record<string, number | null>;
  prev?: Record<string, number | null>;
}

const passes = (v: number | null, h: ExploreHaving) =>
  v != null && (h.op === '>' ? v > h.value : h.op === '>=' ? v >= h.value : h.op === '<' ? v < h.value : v <= h.value);

/** Compute rows + total, apply conditions, sort and cut to the limit. */
export function finish(
  spec: ReturnType<typeof normalizeSpec>,
  cur: Map<string, { keys: string[]; b: B }>,
  prev: Map<string, { keys: string[]; b: B }> | null,
): { rows: ExploreRow[]; total: ExploreRow; matched: number; truncated: boolean } {
  const ids = allMetrics(spec);
  const totalB: B = {};
  const prevTotalB: B = {};
  let rows: ExploreRow[] = [];
  for (const [k, e] of cur) {
    for (const [bk, v] of Object.entries(e.b)) totalB[bk] = (totalB[bk] ?? 0) + v;
    const values = Object.fromEntries(ids.map((m) => [m, computeMetric(m, e.b)]));
    const pe = prev?.get(k);
    rows.push({ keys: e.keys, values, ...(prev ? { prev: Object.fromEntries(spec.metrics.map((m) => [m, pe ? computeMetric(m, pe.b) : null])) } : {}) });
  }
  if (prev) for (const e of prev.values()) for (const [bk, v] of Object.entries(e.b)) prevTotalB[bk] = (prevTotalB[bk] ?? 0) + v;
  // Drop empty buckets (every requested metric zero/null) — e.g. a campaign with no spend and no orders.
  rows = rows.filter((r) => spec.metrics.some((m) => (r.values[m] ?? 0) !== 0));
  rows = rows.filter((r) => spec.having.every((h) => passes(r.values[h.metric], h)));
  const matched = rows.length;
  const timeIdx = spec.by.findIndex(isTime);
  if (spec.sort) {
    const { metric, dir } = spec.sort;
    const sign = dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      const x = a.values[metric];
      const y = b.values[metric];
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (x - y) * sign;
    });
  } else if (timeIdx >= 0) {
    rows.sort((a, b) => (a.keys[timeIdx] < b.keys[timeIdx] ? -1 : a.keys[timeIdx] > b.keys[timeIdx] ? 1 : 0));
    if (spec.by[timeIdx] === 'weekday') rows.sort((a, b) => Number(a.keys[timeIdx]) - Number(b.keys[timeIdx]));
  } else {
    const m = spec.metrics[0];
    rows.sort((a, b) => (b.values[m] ?? -Infinity) - (a.values[m] ?? -Infinity));
  }
  const truncated = rows.length > spec.limit;
  rows = rows.slice(0, spec.limit);
  const total: ExploreRow = {
    keys: spec.by.map(() => 'Total'),
    values: Object.fromEntries(spec.metrics.map((m) => [m, computeMetric(m, totalB)])),
    ...(prev ? { prev: Object.fromEntries(spec.metrics.map((m) => [m, computeMetric(m, prevTotalB)])) } : {}),
  };
  return { rows, total, matched, truncated };
}

/** Human label of a bucket key (names resolved by the caller via `names`). */
export function keyLabel(d: Dim, key: string, names: Map<string, string>): string {
  if (key === '') return d === 'channel' ? 'Direct / unknown' : '—';
  if (d === 'weekday') return WEEKDAYS[Number(key)] ?? key;
  if (d === 'customer_type') return key === 'new' ? 'New' : 'Returning';
  if (d === 'city') return key.replace(/\b\w/g, (c) => c.toUpperCase());
  return names.get(`${d}:${key}`) ?? key;
}

/** Previous period of equal length (for compare). */
export function prevRange(from: string, to: string): { from: string; to: string } {
  const len = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const f = new Date(Date.parse(from) - len * 86_400_000).toISOString().slice(0, 10);
  const t = new Date(Date.parse(from) - 86_400_000).toISOString().slice(0, 10);
  return { from: f, to: t };
}

/** One-line catalogue for prompts / the UI. */
export function catalogText(): string {
  const src = (m: MetricDef) => m.needs.join('+');
  return (
    `Metrics: ${METRIC_IDS.map((id) => `${id} (${METRICS_X[id].label}; ${src(METRICS_X[id])})`).join(', ')}.\n` +
    `Breakdowns: time ${TIME_DIMS.join('/')} work everywhere; ${ORDER_DIMS.join('/')} only with orders/attributed metrics; ` +
    `channel only with attributed metrics; ${AD_DIMS.join('/')} only with ads/attributed metrics; account only with ads metrics.`
  );
}
