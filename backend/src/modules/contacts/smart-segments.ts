import { createHash } from 'crypto';
import { formatMoney } from '../../common/utils/money';
import type { ContactFilter } from './contact-query';

/**
 * Smart segments (Dec-2026) — THE rules file. Pure + unit-tested
 * (smart-segments.spec.ts). SmartSegmentsService only gathers numbers and
 * writes rows; every threshold, preset and name is decided here.
 *
 * Customer presets come from the customer registry (orders = KEPT orders,
 * ltv = NET after discount). Product presets come from `customer_products`.
 * Thresholds adapt to each tenant's own data; the tenant can override any.
 */

export const SEG_TAG_PREFIX = 'seg: ';
/** Enough buyers to say anything about "top" customers. */
export const MIN_BUYERS_FOR_VIP = 10;
export const MIN_BUYERS_FOR_PRODUCT = 10;
export const TOP_PRODUCTS = 5;
export const TOP_CATEGORIES = 3;

export interface Thresholds {
  /** Net spent to count as VIP (with ≥ 2 orders). null = not enough buyers. */
  vipLtv: number | null;
  /** Repeat buyer silent this many days = at risk. */
  atRiskDays: number;
  /** Silent this many days = lost. */
  lostDays: number;
  /** First order within this many days = new customer. */
  newDays: number;
  /** % of orders returned = high returns (with ≥ 2 returns). */
  highReturnRate: number;
}

export type ThresholdKey = keyof Thresholds;
export const THRESHOLD_KEYS: ThresholdKey[] = ['vipLtv', 'atRiskDays', 'lostDays', 'newDays', 'highReturnRate'];

export interface ComputedThresholds extends Thresholds {
  buyers: number;
  repeatBuyers: number;
  currency: string | null;
  computedAt: string;
}

export interface ThresholdInput {
  /** Net LTV of every buyer (kept orders ≥ 1), any order. */
  ltvs: number[];
  /** Average days between orders, one per repeat buyer. */
  repeatGaps: number[];
  currency: string | null;
  now?: Date;
}

const round = (n: number, step: number) => Math.max(step, Math.round(n / step) * step);

/** Value at percentile p (0–1) of an unsorted list (nearest-rank). */
export function percentile(values: number[], p: number): number | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const idx = Math.min(v.length - 1, Math.max(0, Math.ceil(p * v.length) - 1));
  return v[idx];
}

/** Adaptive thresholds from the tenant's own buyers. */
export function computeThresholds(input: ThresholdInput): ComputedThresholds {
  const buyers = input.ltvs.filter((x) => Number.isFinite(x) && x > 0);
  let vipLtv: number | null = null;
  if (buyers.length >= MIN_BUYERS_FOR_VIP) {
    // Top 10%; with few buyers the 90th percentile is one outlier → use top 25%.
    const p = buyers.length >= 50 ? 0.9 : 0.75;
    const raw = percentile(buyers, p);
    if (raw != null && raw > 0) vipLtv = raw >= 1000 ? round(raw, 100) : round(raw, 1);
  }
  const gap = percentile(input.repeatGaps.filter((g) => g > 0), 0.5);
  const atRiskDays = Math.min(365, Math.max(45, Math.round((gap ?? 30) * 2)));
  const lostDays = Math.min(730, Math.max(120, atRiskDays * 2));
  return {
    vipLtv,
    atRiskDays,
    lostDays,
    newDays: 30,
    highReturnRate: 50,
    buyers: buyers.length,
    repeatBuyers: input.repeatGaps.length,
    currency: input.currency,
    computedAt: (input.now ?? new Date()).toISOString(),
  };
}

export interface SegmentSettings {
  enabled: boolean;
  autoTags: boolean;
  overrides: Partial<Record<ThresholdKey, number>>;
  computed: ComputedThresholds | null;
  /** Last full refresh (ISO). */
  refreshedAt: string | null;
  /** Last product table rebuild (ISO). */
  productsAt: string | null;
}

/** The ONE reader of `companies.segment_settings` (tolerates null / legacy / junk). */
export function resolveSegmentSettings(raw: unknown): SegmentSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const ov = (o.overrides && typeof o.overrides === 'object' ? o.overrides : {}) as Record<string, unknown>;
  const overrides: Partial<Record<ThresholdKey, number>> = {};
  for (const k of THRESHOLD_KEYS) {
    const n = Number(ov[k]);
    if (ov[k] != null && ov[k] !== '' && Number.isFinite(n) && n >= 0) overrides[k] = clampThreshold(k, n);
  }
  return {
    enabled: o.enabled !== false,
    autoTags: o.autoTags !== false,
    overrides,
    computed: o.computed && typeof o.computed === 'object' ? (o.computed as ComputedThresholds) : null,
    refreshedAt: typeof o.refreshedAt === 'string' ? o.refreshedAt : null,
    productsAt: typeof o.productsAt === 'string' ? o.productsAt : null,
  };
}

export function clampThreshold(k: ThresholdKey, n: number): number {
  switch (k) {
    case 'vipLtv': return Math.max(0, n);
    case 'highReturnRate': return Math.min(100, Math.max(1, Math.round(n)));
    case 'newDays': return Math.min(365, Math.max(1, Math.round(n)));
    default: return Math.min(1825, Math.max(7, Math.round(n)));
  }
}

/** Overrides win over the computed numbers; at-risk always ends before lost. */
export function resolveThresholds(s: SegmentSettings): Thresholds {
  const c = s.computed;
  const t: Thresholds = {
    vipLtv: s.overrides.vipLtv ?? c?.vipLtv ?? null,
    atRiskDays: s.overrides.atRiskDays ?? c?.atRiskDays ?? 60,
    lostDays: s.overrides.lostDays ?? c?.lostDays ?? 180,
    newDays: s.overrides.newDays ?? c?.newDays ?? 30,
    highReturnRate: s.overrides.highReturnRate ?? c?.highReturnRate ?? 50,
  };
  if (t.lostDays <= t.atRiskDays) t.lostDays = t.atRiskDays + 30;
  return t;
}

export type SegmentFilter = Partial<ContactFilter>;

export interface PresetDef {
  key: string;
  name: string;
  description: string;
  group: 'customer' | 'product';
  filter: SegmentFilter;
}

/** Customer-lifecycle presets. A preset whose data isn't there yet is left out. */
export function customerPresets(t: Thresholds, currency: string | null): PresetDef[] {
  const out: PresetDef[] = [];
  if (t.vipLtv != null && t.vipLtv > 0) {
    out.push({
      key: 'vip', group: 'customer', name: 'VIP customers',
      description: `Spent ${formatMoney(t.vipLtv, currency)} or more (after discount) across 2+ orders`,
      filter: { ordersMin: 2, ltvMin: t.vipLtv },
    });
  }
  out.push(
    {
      key: 'repeat', group: 'customer', name: 'Repeat customers',
      description: '2 or more orders kept (not cancelled or returned)',
      filter: { ordersMin: 2 },
    },
    {
      key: 'one_time', group: 'customer', name: 'One-time buyers',
      description: 'Exactly 1 order kept — good for a second-order offer',
      filter: { ordersMin: 1, ordersMax: 1 },
    },
    {
      key: 'new', group: 'customer', name: 'New customers',
      description: `First order in the last ${t.newDays} days`,
      filter: { hasOrders: true, firstOrderWithinDays: t.newDays },
    },
    {
      key: 'at_risk', group: 'customer', name: 'At risk',
      description: `Repeat customers with no order for ${t.atRiskDays}–${t.lostDays} days`,
      filter: { ordersMin: 2, noOrderForDays: t.atRiskDays, lastOrderWithinDays: t.lostDays },
    },
    {
      key: 'lost', group: 'customer', name: 'Lost customers',
      description: `Bought before, nothing in the last ${t.lostDays} days`,
      filter: { hasOrders: true, noOrderForDays: t.lostDays },
    },
    {
      key: 'never_ordered', group: 'customer', name: 'Chatted, never ordered',
      description: 'Messaged you in the last 90 days but have no order',
      filter: { hasOrders: false, messagedWithinDays: 90 },
    },
    {
      key: 'high_returns', group: 'customer', name: 'High returns',
      description: `2+ returned parcels and ${t.highReturnRate}% or more of orders came back`,
      filter: { returnedMin: 2, returnRateMin: t.highReturnRate },
    },
    {
      key: 'ad_leads', group: 'customer', name: 'Ad leads to convert',
      description: 'Came from a WhatsApp ad in the last 60 days, no order yet',
      filter: { fromAd: true, hasOrders: false, messagedWithinDays: 60 },
    },
  );
  return out;
}

export interface ProductStat {
  key: string;
  title: string;
  buyers: number;
  repeatBuyers: number;
}
export interface CategoryStat {
  category: string;
  buyers: number;
}
export interface PairStat {
  a: string;
  aTitle: string;
  b: string;
  bTitle: string;
  together: number;
}

const short = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/** Product presets: top sellers, their repeat buyers, one cross-sell, top categories. */
export function productPresets(input: {
  products: ProductStat[];
  categories: CategoryStat[];
  pair: PairStat | null;
}): PresetDef[] {
  const out: PresetDef[] = [];
  const top = input.products
    .filter((p) => p.buyers >= MIN_BUYERS_FOR_PRODUCT)
    .sort((a, b) => b.buyers - a.buyers || a.title.localeCompare(b.title))
    .slice(0, TOP_PRODUCTS);
  for (const p of top) {
    out.push({
      key: `p_bought:${short(p.key)}`, group: 'product',
      name: cut(`Bought ${p.title}`, 120),
      description: `Ordered ${p.title} (not cancelled)`,
      filter: { boughtProducts: [p.key] },
    });
    if (p.repeatBuyers >= MIN_BUYERS_FOR_PRODUCT) {
      out.push({
        key: `p_repeat:${short(p.key)}`, group: 'product',
        name: cut(`Re-buyers · ${p.title}`, 120),
        description: `Ordered ${p.title} in 2 or more orders — ready for a refill reminder`,
        filter: { boughtProducts: [p.key], productOrdersMin: 2 },
      });
    }
  }
  const pair = input.pair;
  if (pair && pair.together >= MIN_BUYERS_FOR_PRODUCT) {
    out.push({
      key: `p_cross:${short(pair.a + '|' + pair.b)}`, group: 'product',
      name: cut(`Bought ${pair.aTitle}, not ${pair.bTitle}`, 120),
      description: `Many buyers of ${pair.aTitle} also buy ${pair.bTitle} — these haven't yet`,
      filter: { boughtProducts: [pair.a], notBoughtProducts: [pair.b] },
    });
  }
  const cats = input.categories
    .filter((c) => c.category && c.buyers >= MIN_BUYERS_FOR_PRODUCT)
    .sort((a, b) => b.buyers - a.buyers)
    .slice(0, TOP_CATEGORIES);
  for (const c of cats) {
    out.push({
      key: `c_fans:${short(c.category.toLowerCase())}`, group: 'product',
      name: cut(`${c.category} fans`, 120),
      description: `Bought 2 or more items from ${c.category}`,
      filter: { boughtCategories: [c.category], categoryUnitsMin: 2 },
    });
  }
  return out;
}

/** The contact tag a segment stamps (≤ 50 chars, system-owned prefix). */
export function segmentTag(name: string): string {
  return cut(SEG_TAG_PREFIX + name.trim(), 50);
}

export const isSegTag = (t: string) => t.toLowerCase().startsWith(SEG_TAG_PREFIX.trim().toLowerCase());

/**
 * New tag list for one contact: keep every non-segment tag as is, replace the
 * segment tags with `want` (the tags of the segments the contact is in).
 * Returns null when nothing changes.
 */
export function mergeSegTags(current: string[], want: string[]): string[] | null {
  const keep = current.filter((t) => !isSegTag(t));
  const oldSeg = current.filter(isSegTag).map((t) => t.toLowerCase()).sort();
  const wantU = [...new Set(want)];
  const newSeg = wantU.map((t) => t.toLowerCase()).sort();
  if (oldSeg.length === newSeg.length && oldSeg.every((t, i) => t === newSeg[i])) return null;
  return [...keep, ...wantU].slice(0, 50);
}

/** Drop segment tags a person typed by hand — the nightly sync owns them. */
export function stripManualSegTags(next: string[], prev: string[]): string[] {
  const prevSeg = new Set(prev.filter(isSegTag).map((t) => t.toLowerCase()));
  return next.filter((t) => !isSegTag(t) || prevSeg.has(t.toLowerCase()));
}

/** Product key from a mirrored line: Shopify product gid when known, else the title. */
export function productKeyOf(productGid: string | null | undefined, title: string | null | undefined): string {
  const g = String(productGid ?? '').trim();
  if (g) return g.slice(0, 191);
  const t = String(title ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return t ? ('t:' + t).slice(0, 191) : '';
}
