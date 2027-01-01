/**
 * Competitor intel — pure rules (unit-tested in ci-math.spec.ts).
 *
 * Everything CodesApp says about a competitor is an ESTIMATE built from public
 * data: the store's /products.json (prices, sale prices, availability and
 * each variant's `updated_at`, which Shopify moves when stock changes — i.e.
 * when something sells), the home page (offers + tools) and the ad library.
 * No cart tricks. Numbers are always shown as ranges / labels, never as fact.
 */

import { createHash } from 'crypto';

// ── settings ───────────────────────────────────────────────────────────────

export interface CiSettings {
  /** Hours between store checks (free). */
  storeEveryHours: number;
  /** Pull competitor ads once a day (paid, billed like Growth Lab generation). */
  ads: boolean;
  /** Pull social profiles once a day (Instagram via own Meta token is free; TikTok/Facebook paid). */
  social: boolean;
  /** Weekly auto-discovery of new competitors (paid ad-library searches). */
  discovery: boolean;
  /** Keywords for discovery; empty = taken from the tenant's best sellers. */
  keywords: string[];
  /** Which changes raise an alert (toast + changes feed highlight). */
  alerts: Record<AlertKind, boolean>;
  /** Show anonymised market benchmarks (other CodesApp stores, 3+ only). */
  market: boolean;
}

export const ALERT_KINDS = ['new_product', 'price_drop', 'sale_start', 'sold_out', 'hot_product', 'new_ad', 'proven_ad', 'offer'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const STORE_EVERY_HOURS = [1, 3, 6, 12] as const;
export const MAX_COMPETITORS = 15;

export const DEFAULT_CI_SETTINGS: CiSettings = {
  storeEveryHours: 3,
  ads: true,
  social: true,
  discovery: true,
  keywords: [],
  alerts: { new_product: true, price_drop: true, sale_start: true, sold_out: false, hot_product: true, new_ad: false, proven_ad: true, offer: true },
  market: true,
};

/** The ONE reader of companies.ci_settings. */
export function resolveCiSettings(raw: unknown): CiSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  const hours = Number(r.storeEveryHours);
  const alertsIn = (r.alerts && typeof r.alerts === 'object' ? r.alerts : {}) as Record<string, unknown>;
  const alerts = {} as Record<AlertKind, boolean>;
  for (const k of ALERT_KINDS) alerts[k] = bool(alertsIn[k], DEFAULT_CI_SETTINGS.alerts[k]);
  const keywords = Array.isArray(r.keywords)
    ? [
        ...new Set(
          r.keywords
            .filter((k): k is string => typeof k === 'string')
            .map((k) => k.trim().toLowerCase().slice(0, 40))
            .filter(Boolean),
        ),
      ].slice(0, 10)
    : [];
  return {
    storeEveryHours: (STORE_EVERY_HOURS as readonly number[]).includes(hours) ? hours : DEFAULT_CI_SETTINGS.storeEveryHours,
    ads: bool(r.ads, DEFAULT_CI_SETTINGS.ads),
    social: bool(r.social, DEFAULT_CI_SETTINGS.social),
    discovery: bool(r.discovery, DEFAULT_CI_SETTINGS.discovery),
    keywords,
    alerts,
    market: bool(r.market, DEFAULT_CI_SETTINGS.market),
  };
}

// ── store products ─────────────────────────────────────────────────────────

export interface StoreProduct {
  handle: string;
  title: string;
  productType: string | null;
  vendor: string | null;
  image: string | null;
  price: number | null;
  maxPrice: number | null;
  compareAt: number | null;
  variants: number;
  availableVariants: number;
  /** Sum of exposed inventory_quantity (rare — most stores hide it). */
  inventory: number | null;
  createdAt: string | null;
  /** Latest product/variant updated_at — moves when stock changes. */
  updatedAt: string | null;
  tags: string[];
}

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown, n: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
const latest = (a: string | null, b: string | null) => {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(b) > Date.parse(a) ? b : a;
};

/** Parse a Shopify storefront /products.json body (tolerant). */
export function parseShopifyProducts(body: string): StoreProduct[] {
  let j: unknown;
  try {
    j = JSON.parse(body);
  } catch {
    return [];
  }
  const list = (j as { products?: unknown[] })?.products;
  if (!Array.isArray(list)) return [];
  const out: StoreProduct[] = [];
  for (const raw of list) {
    const p = raw as Record<string, unknown>;
    const handle = str(p.handle, 191);
    const title = str(p.title, 255);
    if (!handle || !title) continue;
    const vs = (Array.isArray(p.variants) ? p.variants : []) as Array<Record<string, unknown>>;
    const prices = vs.map((v) => num(v.price)).filter((x): x is number => x != null && x > 0);
    const compares = vs.map((v) => num(v.compare_at_price)).filter((x): x is number => x != null && x > 0);
    const invs = vs.map((v) => (typeof v.inventory_quantity === 'number' ? v.inventory_quantity : null));
    const hasInv = vs.length > 0 && invs.every((x) => x != null);
    let updatedAt = str(p.updated_at, 40);
    for (const v of vs) updatedAt = latest(updatedAt, str(v.updated_at, 40));
    const price = prices.length ? Math.min(...prices) : null;
    const compareAt = compares.length ? Math.max(...compares) : null;
    const images = (Array.isArray(p.images) ? p.images : []) as Array<Record<string, unknown>>;
    const tags = Array.isArray(p.tags) ? p.tags : typeof p.tags === 'string' ? p.tags.split(',') : [];
    out.push({
      handle,
      title,
      productType: str(p.product_type, 128),
      vendor: str(p.vendor, 128),
      image: str(images[0]?.src, 500),
      price,
      maxPrice: prices.length ? Math.max(...prices) : null,
      compareAt: compareAt != null && price != null && compareAt > price ? compareAt : null,
      variants: vs.length,
      availableVariants: vs.filter((v) => v.available !== false).length,
      inventory: hasInv ? (invs as number[]).reduce((a, b) => a + Math.max(0, b), 0) : null,
      createdAt: str(p.created_at, 40),
      updatedAt,
      tags: (tags as unknown[])
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 12),
    });
  }
  return out;
}

/**
 * Parse a WooCommerce Store API page (/wp-json/wc/store/v1/products — public).
 * Woo gives no updated_at, so momentum on Woo stores comes from sell-outs only.
 */
export function parseWooProducts(body: string): StoreProduct[] {
  let j: unknown;
  try {
    j = JSON.parse(body);
  } catch {
    return [];
  }
  if (!Array.isArray(j)) return [];
  const out: StoreProduct[] = [];
  for (const raw of j) {
    const p = raw as Record<string, unknown>;
    const title = str(typeof p.name === 'string' ? p.name.replace(/<[^>]+>/g, '') : null, 255);
    const link = str(p.permalink, 500);
    const handle = str(p.slug, 191) ?? (link ? (link.replace(/\/$/, '').split('/').pop() ?? null) : null);
    if (!title || !handle) continue;
    const pr = (p.prices ?? {}) as Record<string, unknown>;
    const minor = Number(pr.currency_minor_unit ?? 0) || 0;
    const money = (v: unknown) => {
      const x = num(v);
      return x == null ? null : x / 10 ** minor;
    };
    const price = money(pr.price);
    const regular = money(pr.regular_price);
    const images = (Array.isArray(p.images) ? p.images : []) as Array<Record<string, unknown>>;
    const cats = (Array.isArray(p.categories) ? p.categories : []) as Array<Record<string, unknown>>;
    const inStock = p.is_in_stock !== false;
    out.push({
      handle,
      title,
      productType: str(cats[0]?.name, 128),
      vendor: null,
      image: str(images[0]?.src, 500),
      price,
      maxPrice: price,
      compareAt: regular != null && price != null && regular > price ? regular : null,
      variants: 1,
      availableVariants: inStock ? 1 : 0,
      inventory: null,
      createdAt: null,
      updatedAt: null,
      tags: [],
    });
  }
  return out;
}

/** % off of a product on sale (0 when not on sale). */
export const discountPct = (p: { price: number | null; compareAt: number | null }) =>
  p.price && p.compareAt && p.compareAt > p.price ? Math.round((1 - p.price / p.compareAt) * 100) : 0;

// ── change detection ───────────────────────────────────────────────────────

export type ProductEventKind = 'new_product' | 'removed' | 'price_drop' | 'price_rise' | 'sale_start' | 'sale_end' | 'sold_out' | 'restock';

export interface ProductState {
  price: number | null;
  compareAt: number | null;
  availableVariants: number;
  variants: number;
  removed?: boolean;
}

export interface ProductEvent {
  kind: ProductEventKind;
  from?: number | null;
  to?: number | null;
  pct?: number;
}

/** Events between the stored state and the new reading. A price move must be ≥3% to count (rounding noise). */
export function diffProduct(prev: ProductState | null, cur: ProductState | null): ProductEvent[] {
  if (!prev && cur) return [{ kind: 'new_product', to: cur.price }];
  if (prev && !cur) return prev.removed ? [] : [{ kind: 'removed', from: prev.price }];
  if (!prev || !cur) return [];
  const ev: ProductEvent[] = [];
  if (prev.removed) ev.push({ kind: 'restock', to: cur.price });
  if (prev.price && cur.price && prev.price !== cur.price) {
    const pct = Math.round(((cur.price - prev.price) / prev.price) * 100);
    if (Math.abs(pct) >= 3) ev.push({ kind: pct < 0 ? 'price_drop' : 'price_rise', from: prev.price, to: cur.price, pct });
  }
  const wasSale = !!(prev.compareAt && prev.price && prev.compareAt > prev.price);
  const isSale = !!(cur.compareAt && cur.price && cur.compareAt > cur.price);
  if (!wasSale && isSale) ev.push({ kind: 'sale_start', from: cur.compareAt, to: cur.price, pct: discountPct(cur) });
  if (wasSale && !isSale) ev.push({ kind: 'sale_end', to: cur.price });
  if (!prev.removed) {
    if (prev.availableVariants > 0 && cur.availableVariants === 0) ev.push({ kind: 'sold_out' });
    if (prev.availableVariants === 0 && cur.availableVariants > 0) ev.push({ kind: 'restock' });
  }
  return ev;
}

// ── momentum ───────────────────────────────────────────────────────────────

export interface ActivityPoint {
  at: Date;
  /** The product's updated_at moved since the previous reading (≈ something sold or stock changed). */
  bumped: boolean;
  inventory: number | null;
  availableVariants: number;
}

export interface Activity {
  bumps7: number;
  bumpsPrev7: number;
  /** Units the exposed inventory dropped by in 7 days (only when the store shows stock). */
  invDrop7: number | null;
  soldOut30: number;
  readings7: number;
}

const DAY = 86_400_000;

/**
 * Activity from the stored readings. Readings are stored only when something
 * changed, so `readings7` (how many times the store was read in 7 days) is
 * passed in when known.
 */
export function activityOf(points: ActivityPoint[], now: Date, readings7Known?: number): Activity {
  const t = now.getTime();
  const sorted = [...points].sort((a, b) => a.at.getTime() - b.at.getTime());
  let bumps7 = 0;
  let bumpsPrev7 = 0;
  let readings7 = 0;
  let soldOut30 = 0;
  let invDrop: number | null = null;
  let prev: ActivityPoint | null = null;
  for (const p of sorted) {
    const age = t - p.at.getTime();
    if (age <= 7 * DAY) {
      readings7++;
      if (p.bumped) bumps7++;
    } else if (age <= 14 * DAY && p.bumped) bumpsPrev7++;
    if (prev && age <= 30 * DAY && prev.availableVariants > 0 && p.availableVariants === 0) soldOut30++;
    if (prev && age <= 7 * DAY && prev.inventory != null && p.inventory != null && p.inventory < prev.inventory) {
      invDrop = (invDrop ?? 0) + (prev.inventory - p.inventory);
    }
    prev = p;
  }
  return { bumps7, bumpsPrev7, invDrop7: invDrop, soldOut30, readings7: readings7Known != null ? Math.max(readings7Known, readings7) : readings7 };
}

/**
 * Some stores (sync apps, bulk price edits, ERP links) touch EVERY product's
 * updated_at on each read. Then "updated_at moved" says nothing about sales:
 * a reading where most products moved together is noise, not 148 sales.
 */
export const STORE_WIDE_SHARE = 0.6;
export function isStoreWideBump(bumped: number, total: number): boolean {
  return total >= 10 && bumped / total >= STORE_WIDE_SHARE;
}

/** The sales signal is unusable when at least half of the week's readings were store-wide touches. */
export function salesSignalNoisy(noisyReadings7: number, readings7: number): boolean {
  return readings7 >= 3 && noisyReadings7 * 2 >= readings7;
}

export type Momentum = 'hot' | 'rising' | 'steady' | 'slow' | 'dead' | 'new' | 'unknown';

/**
 * Label from how often the product's stock moved. `pollsPerDay` = readings a
 * day (more readings can see more separate sales).
 */
export function momentumOf(a: Activity, opts: { ageDays: number; pollsPerDay: number }): Momentum {
  if (a.readings7 < 3) return opts.ageDays < 7 ? 'new' : 'unknown';
  const rate = a.bumps7 / Math.max(1, a.readings7); // share of readings where it moved
  const perDay = a.invDrop7 != null ? a.invDrop7 / 7 : a.bumps7 / 7;
  if (opts.ageDays < 7 && a.bumps7 >= 2) return 'new';
  if (rate >= 0.5 || perDay >= Math.max(2, opts.pollsPerDay * 0.5) || a.soldOut30 >= 2) return 'hot';
  if (a.bumps7 >= 3 && a.bumps7 >= a.bumpsPrev7 * 1.5) return 'rising';
  if (a.bumps7 >= 2) return 'steady';
  if (a.bumps7 >= 1) return 'slow';
  return 'dead';
}

/**
 * Units sold in 7 days as a range. With exposed stock it's the stock drop
 * (still a range: restocks hide sales). Otherwise each reading where stock
 * moved means at least 1 sale; several sales between two readings look like
 * one, so the high end assumes up to 3 per moved reading.
 */
export function estUnits7(a: Activity): { low: number; high: number; basis: 'stock' | 'activity' } {
  if (a.invDrop7 != null) return { low: a.invDrop7, high: Math.round(a.invDrop7 * 1.25), basis: 'stock' };
  return { low: a.bumps7, high: a.bumps7 * 3, basis: 'activity' };
}

// ── ads ────────────────────────────────────────────────────────────────────

/** Same creative = same normalised copy start + same first media path. */
export function creativeKey(ad: { body: string | null; title: string | null; images?: string[]; thumbs?: string[] }): string {
  const text = `${ad.body ?? ''} ${ad.title ?? ''}`
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 160);
  const media = (ad.images?.[0] ?? ad.thumbs?.[0] ?? '').replace(/\?.*$/, '').split('/').pop() ?? '';
  return createHash('sha1').update(`${text}|${media}`).digest('hex').slice(0, 20);
}

/** First sentence / line of the copy — ads sharing it are versions of one idea. */
export function hookOf(body: string | null): string {
  const t = (body ?? '').trim().split(/[\n.!?]/)[0] ?? '';
  return t
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 60);
}

export interface AdStrengthInput {
  startedAt: Date | null;
  endedAt: Date | null;
  lastSeen: Date;
  active: boolean;
  /** Ads with the same creative running at once (scaling across ad sets/pages). */
  copies: number;
  /** Different creatives sharing this ad's hook (the idea keeps getting new versions). */
  versions: number;
}

export type AdLabel = 'proven' | 'scaling' | 'testing' | 'stopped';

export function adDays(a: Pick<AdStrengthInput, 'startedAt' | 'endedAt' | 'lastSeen' | 'active'>, now: Date): number {
  if (!a.startedAt) return 0;
  const end = a.active ? now.getTime() : (a.endedAt ?? a.lastSeen).getTime();
  return Math.max(0, Math.floor((end - a.startedAt.getTime()) / DAY));
}

/**
 * 0–100. Days running carries most (nobody keeps paying for a losing ad),
 * then copies (scaling), then new versions of the same idea. Honest proxy —
 * no spend or results exist for other brands' ads.
 */
export function adStrength(a: AdStrengthInput, now: Date): { score: number; label: AdLabel; days: number } {
  const days = adDays(a, now);
  const dayPart = Math.min(1, days / 60); // 60+ days = full marks
  const copyPart = Math.min(1, (Math.max(1, a.copies) - 1) / 9); // 10+ copies
  const versionPart = Math.min(1, (Math.max(1, a.versions) - 1) / 4); // 5+ versions
  let score = Math.round(100 * (0.6 * dayPart + 0.25 * copyPart + 0.15 * versionPart));
  if (!a.active) score = Math.round(score * 0.7);
  let label: AdLabel;
  if (!a.active) label = 'stopped';
  else if (days >= 30) label = 'proven';
  else if (a.copies >= 3 || (days >= 14 && a.versions >= 2)) label = 'scaling';
  else label = 'testing';
  return { score, label, days };
}

/** Spend band from ads running at once × how long they run. Never a rupee figure. */
export function spendBand(liveAds: number, avgDays: number): 'none' | 'low' | 'mid' | 'high' {
  const load = liveAds * Math.min(1, avgDays / 30);
  if (liveAds === 0) return 'none';
  if (load >= 25) return 'high';
  if (load >= 6) return 'mid';
  return 'low';
}

/** Angles the AI breakdown may tag an ad with (on top of the Creative lab tags). */
export const AD_ANGLES = [
  'price',
  'discount',
  'quality',
  'new_arrival',
  'bestseller',
  'social_proof',
  'problem_solution',
  'lifestyle',
  'gift',
  'urgency',
  'free_delivery',
  'cod',
  'bundle',
  'comparison',
  'founder_story',
] as const;

// ── home page: offers + tools ──────────────────────────────────────────────

export interface Offers {
  freeDelivery: boolean;
  cod: boolean;
  maxPercentOff: number | null;
  bundle: boolean;
  announcements: string[];
}

const stripTags = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

/** Offers from the home page text (announcement bar first). */
export function detectOffers(html: string): Offers {
  const bars: string[] = [];
  const barRe =
    /<(?:div|section|p|a|span)[^>]*class="[^"]*(?:announcement|promo-bar|top-bar|marquee)[^"]*"[^>]*>([\s\S]{0,600}?)<\/(?:div|section|p|a|span)>/gi;
  let m: RegExpExecArray | null;
  while ((m = barRe.exec(html)) && bars.length < 5) {
    const t = stripTags(m[1]).trim();
    if (t.length >= 4 && !bars.includes(t)) bars.push(t.slice(0, 160));
  }
  const text = stripTags(html).toLowerCase();
  const pcts = [...text.matchAll(/(?:upto|up to|flat|save|get)?\s*(\d{1,2})\s?%\s?(?:off|discount|sale)/g)]
    .map((x) => Number(x[1]))
    .filter((n) => n > 0 && n < 95);
  return {
    freeDelivery: /free (?:delivery|shipping)|delivery free|free home delivery/.test(text),
    cod: /cash on delivery|\bcod\b/.test(text),
    maxPercentOff: pcts.length ? Math.max(...pcts) : null,
    bundle: /\bbundle\b|buy \d+ get \d+|\bbogo\b|combo deal|\bcombo\b/.test(text),
    announcements: bars,
  };
}

export interface TechHit {
  key: string;
  label: string;
  group: 'platform' | 'pixel' | 'reviews' | 'cod' | 'chat' | 'email' | 'upsell' | 'analytics';
}

const TECH: Array<TechHit & { re: RegExp }> = [
  { key: 'shopify', label: 'Shopify', group: 'platform', re: /cdn\.shopify\.com|Shopify\.theme/i },
  { key: 'woocommerce', label: 'WooCommerce', group: 'platform', re: /woocommerce|wp-content\/plugins\/woo/i },
  { key: 'meta_pixel', label: 'Meta pixel', group: 'pixel', re: /connect\.facebook\.net\/[^"']*fbevents|fbq\(/i },
  { key: 'tiktok_pixel', label: 'TikTok pixel', group: 'pixel', re: /analytics\.tiktok\.com|ttq\.load/i },
  { key: 'snap_pixel', label: 'Snap pixel', group: 'pixel', re: /sc-static\.net\/scevent|snaptr\(/i },
  { key: 'google_ads', label: 'Google Ads', group: 'pixel', re: /googleads\.g\.doubleclick|gtag\([^)]*AW-/i },
  { key: 'ga4', label: 'Google Analytics', group: 'analytics', re: /googletagmanager\.com\/gtag\/js\?id=G-|gtag\([^)]*G-/i },
  { key: 'gtm', label: 'Google Tag Manager', group: 'analytics', re: /googletagmanager\.com\/gtm\.js/i },
  { key: 'clarity', label: 'Microsoft Clarity', group: 'analytics', re: /clarity\.ms/i },
  { key: 'judgeme', label: 'Judge.me reviews', group: 'reviews', re: /judge\.me|judgeme/i },
  { key: 'loox', label: 'Loox reviews', group: 'reviews', re: /loox\.io/i },
  { key: 'yotpo', label: 'Yotpo', group: 'reviews', re: /yotpo/i },
  { key: 'stamped', label: 'Stamped reviews', group: 'reviews', re: /stamped\.io/i },
  { key: 'releasit', label: 'Releasit COD form', group: 'cod', re: /releasit/i },
  { key: 'easysell', label: 'EasySell COD form', group: 'cod', re: /easysell|easy-sell/i },
  { key: 'codform', label: 'COD order form', group: 'cod', re: /cod-?form|codform/i },
  { key: 'whatsapp', label: 'WhatsApp chat button', group: 'chat', re: /wa\.me\/|api\.whatsapp\.com\/send/i },
  { key: 'tidio', label: 'Tidio chat', group: 'chat', re: /tidio/i },
  { key: 'klaviyo', label: 'Klaviyo', group: 'email', re: /klaviyo/i },
  { key: 'omnisend', label: 'Omnisend', group: 'email', re: /omnisend/i },
  { key: 'reconvert', label: 'ReConvert upsell', group: 'upsell', re: /reconvert/i },
  { key: 'frequently_bought', label: 'Frequently-bought-together', group: 'upsell', re: /frequently-?bought/i },
];

export function detectTech(html: string): TechHit[] {
  return TECH.filter((t) => t.re.test(html)).map(({ key, label, group }) => ({ key, label, group }));
}

/** The Shopify theme name, when the page says it. */
export function themeName(html: string): string | null {
  const m = html.match(/Shopify\.theme\s*=\s*\{[^}]*"name"\s*:\s*"([^"]{1,60})"/);
  return m ? m[1] : null;
}

// ── head-to-head product matching ──────────────────────────────────────────

const STOP = new Set([
  'the',
  'and',
  'for',
  'with',
  'new',
  'of',
  'a',
  'an',
  'in',
  'pk',
  'by',
  'set',
  'pcs',
  'pc',
  'piece',
  'pack',
  'size',
  'color',
  'colour',
  'men',
  'women',
  'mens',
  'womens',
]);

export function titleTokens(t: string): string[] {
  return [
    ...new Set(
      t
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .split(' ')
        .filter((w) => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w)),
    ),
  ];
}

export function similarity(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const sb = new Set(b);
  const inter = a.filter((w) => sb.has(w)).length;
  return inter / (a.length + b.length - inter);
}

export interface OwnProduct {
  key: string;
  title: string;
  price: number | null;
  units90: number;
  returnRate: number | null;
}

export interface ProductMatch<T> {
  theirs: T;
  ours: OwnProduct;
  score: number;
  /** + = theirs is dearer than ours, − = cheaper (% of our price). */
  pricePct: number | null;
}

/** Best own product per competitor product (Jaccard ≥ minScore on title words). */
export function matchProducts<T extends { title: string; price: number | null }>(theirs: T[], ours: OwnProduct[], minScore = 0.45): Array<ProductMatch<T>> {
  const ourTok = ours.map((o) => ({ o, t: titleTokens(o.title) }));
  const out: Array<ProductMatch<T>> = [];
  for (const p of theirs) {
    const tt = titleTokens(p.title);
    let best: { o: OwnProduct; s: number } | null = null;
    for (const { o, t } of ourTok) {
      const s = similarity(tt, t);
      if (s >= minScore && (!best || s > best.s || (s === best.s && o.units90 > best.o.units90))) best = { o, s };
    }
    if (best) {
      const pricePct = best.o.price && p.price ? Math.round(((p.price - best.o.price) / best.o.price) * 100) : null;
      out.push({ theirs: p, ours: best.o, score: Math.round(best.s * 100) / 100, pricePct });
    }
  }
  return out.sort((a, b) => b.ours.units90 - a.ours.units90 || b.score - a.score);
}

// ── market benchmarks ──────────────────────────────────────────────────────

/** Minimum other stores before any market number is shown (anonymity). */
export const MARKET_MIN_STORES = 3;

export function quartiles(vals: number[]): { p25: number; median: number; p75: number; n: number } | null {
  const v = vals.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length < MARKET_MIN_STORES) return null;
  const q = (p: number) => {
    const i = (v.length - 1) * p;
    const lo = Math.floor(i);
    const hi = Math.ceil(i);
    return v[lo] + (v[hi] - v[lo]) * (i - lo);
  };
  const r = (x: number) => Math.round(x * 100) / 100;
  return { p25: r(q(0.25)), median: r(q(0.5)), p75: r(q(0.75)), n: v.length };
}

/** Where `mine` sits: 'top' (best quarter), 'above', 'below', 'bottom'. `higherIsBetter` flips for returns. */
export function marketPosition(
  mine: number | null,
  q: { p25: number; median: number; p75: number } | null,
  higherIsBetter = true,
): 'top' | 'above' | 'below' | 'bottom' | null {
  if (mine == null || !q) return null;
  const s = higherIsBetter ? mine : -mine;
  const [p25, med, p75] = higherIsBetter ? [q.p25, q.median, q.p75] : [-q.p75, -q.median, -q.p25];
  if (s >= p75) return 'top';
  if (s >= med) return 'above';
  if (s >= p25) return 'below';
  return 'bottom';
}

/** Discovery keywords from the tenant's best-selling product titles. */
export function keywordsFromTitles(titles: string[], max = 5): string[] {
  const count = new Map<string, number>();
  for (const t of titles) for (const w of titleTokens(t)) if (w.length >= 4) count.set(w, (count.get(w) ?? 0) + 1);
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([w]) => w);
}

/** Normalise a store host from a URL / domain the person typed. */
export function hostOf(v: string | null | undefined): string | null {
  if (!v || !v.trim()) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v.trim()) ? v.trim() : `https://${v.trim()}`);
    const h = u.hostname.replace(/^www\./, '').toLowerCase();
    return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) ? h : null;
  } catch {
    return null;
  }
}
