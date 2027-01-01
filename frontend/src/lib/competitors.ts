import { apiFetch } from '@/lib/api';

/** Competitor intel API (`/api/competitors`, owner/admin, module `competitor_intel`). */

export type Momentum = 'hot' | 'rising' | 'steady' | 'slow' | 'dead' | 'new' | 'unknown';
export type AdLabel = 'proven' | 'scaling' | 'testing' | 'stopped';
export const ALERT_KINDS = ['new_product', 'price_drop', 'sale_start', 'sold_out', 'hot_product', 'new_ad', 'proven_ad', 'offer'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export interface CiSettings {
  storeEveryHours: number;
  ads: boolean;
  social: boolean;
  discovery: boolean;
  keywords: string[];
  alerts: Record<AlertKind, boolean>;
  market: boolean;
}

export interface StoreStats {
  platform: 'shopify' | 'woo' | null;
  products: number;
  live: number;
  onSale: number;
  avgDiscount: number;
  medianPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  new7d: number;
  complete: boolean;
}
export interface AdStats {
  live: number;
  proven: number;
  scaling: number;
  testing: number;
  avgDays: number;
  spendBand: 'none' | 'low' | 'mid' | 'high';
  creatives: number;
}
export interface Offers {
  freeDelivery: boolean;
  cod: boolean;
  maxPercentOff: number | null;
  bundle: boolean;
  announcements: string[];
}
export interface SocialStat {
  followers: number | null;
  posts: number | null;
  avgEngagement: number | null;
  engagementRate: number | null;
  posts7d: number;
  name: string | null;
  likesTotal: number | null;
  source: 'meta' | 'scrapecreators';
  best: Array<{ at: string | null; likes: number | null; comments: number | null; views: number | null; url: string | null; caption: string | null }>;
}
export type Social = Partial<Record<'instagram' | 'tiktok' | 'facebook', SocialStat>>;
export interface Tech {
  tools: Array<{ key: string; label: string; group: string }>;
  theme: string | null;
}

export interface CiCompetitor {
  id: number;
  name: string;
  logo: string | null;
  source: string;
  active: boolean;
  website: string | null;
  shopifyDomain: string | null;
  fbPage: string | null;
  igHandle: string | null;
  tiktokHandle: string | null;
  notes: string | null;
  error: string | null;
  checkedAt: string | null;
  store: StoreStats | null;
  ads: AdStats | null;
  offers: Offers | null;
  social: Social | null;
  hotProducts: number;
  changes7d: number;
  lastChangeAt: string | null;
}

export interface CiEvent {
  id: number;
  competitorId: number;
  competitor?: string;
  kind: string;
  title: string;
  data: Record<string, unknown> | null;
  alert: boolean;
  at: string;
  productId: number | null;
  adId: number | null;
}

export interface CiOverview {
  settings: CiSettings;
  currency: string | null;
  adLibrary: boolean;
  budget: { period: string; spentMicros: number; capCents: number } | null;
  summary: { at: string; summary?: string; moves?: Array<{ title: string; why: string }>; changes?: number } | null;
  competitors: CiCompetitor[];
  feed: CiEvent[];
}

export interface CiAd {
  id: number;
  competitorId: number;
  providerAdId: string;
  body: string | null;
  title: string | null;
  cta: string | null;
  link: string | null;
  images: string[];
  videos: string[];
  thumbs: string[];
  startedAt: string | null;
  endedAt: string | null;
  firstSeen: string;
  active: boolean;
  days: number;
  copies: number;
  versions: number;
  strength: number | null;
  label: AdLabel | null;
  tags: AdBreakdown | null;
  saved: boolean;
  libraryUrl: string;
  competitor?: { id: number; name: string; logo: string | null } | null;
}

export interface AdBreakdown {
  hook: string;
  angles: string[];
  format: string | null;
  offer: string | null;
  language: string | null;
  why: string;
  idea: string;
}

export interface CiProduct {
  id: number;
  handle: string;
  title: string;
  type: string | null;
  image: string | null;
  url: string | null;
  price: number | null;
  maxPrice: number | null;
  compareAt: number | null;
  discount: number;
  variants: number;
  available: number;
  inventory: number | null;
  momentum: Momentum;
  estLow: number;
  estHigh: number;
  estBasis: 'stock' | 'activity';
  createdAt: string;
  removedAt: string | null;
}

export interface CiProfile {
  competitor: {
    id: number;
    name: string;
    logo: string | null;
    website: string | null;
    shopify_domain: string | null;
    fb_page: string | null;
    ig_handle: string | null;
    tiktok_handle: string | null;
    notes: string | null;
    active: boolean;
    ci_error: string | null;
    ci_store_at: string | null;
    ci_ads_at: string | null;
    ci_social_at: string | null;
    ci_site_at: string | null;
  };
  currency: string | null;
  latest: { store?: StoreStats; offers?: Offers; tech?: Tech; social?: Social; ads?: AdStats };
  /** 'noisy' = the store touches every product on each read, so sales can't be estimated. */
  salesSignal?: 'ok' | 'noisy';
  history: Array<{
    day: string;
    products: number | null;
    onSale: number | null;
    avgDiscount: number | null;
    liveAds: number | null;
    provenAds: number | null;
    igFollowers: number | null;
    ttFollowers: number | null;
  }>;
  products: CiProduct[];
  ads: CiAd[];
  events: CiEvent[];
}

export interface OwnProduct {
  key: string;
  title: string;
  price: number | null;
  units90: number;
  returnRate: number | null;
}
export interface H2hTheirs {
  title: string;
  price: number | null;
  discount: number;
  momentum: Momentum;
  pricePct: number | null;
  image: string | null;
  score: number;
}
export interface HeadToHead {
  currency: string | null;
  own: { products: number; medianPrice: number | null; liveAds: number; returnRate: number | null } | null;
  competitors: Array<{
    id: number;
    name: string;
    logo: string | null;
    store: StoreStats | null;
    ads: AdStats | null;
    offers: Offers | null;
    social: Social | null;
  }>;
  rows: Array<{ ours: OwnProduct; theirs: Record<string, H2hTheirs> }>;
  insights: Array<{ tone: 'warn' | 'good' | 'info'; text: string }>;
}

export interface MarketMetric {
  key: string;
  label: string;
  unit: 'pct' | 'money';
  mine: number | null;
  market: { p25: number; median: number; p75: number; n: number } | null;
  position: 'top' | 'above' | 'below' | 'bottom' | null;
}
export interface Market {
  enabled: boolean;
  currency?: string | null;
  minStores?: number;
  metrics: MarketMetric[];
  angles: Array<{ angle: string; share: number }>;
}

export interface Suggestion {
  id: number;
  name: string;
  fbPage: string | null;
  website: string | null;
  reason: string;
  sample: { copy?: string } | null;
  score: number;
  at: string;
}

export interface CompetitorInput {
  name: string;
  fbPage?: string;
  igHandle?: string;
  tiktokHandle?: string;
  website?: string;
  shopifyDomain?: string;
  notes?: string;
  active?: boolean;
}

export const getOverview = () => apiFetch<CiOverview>('/competitors');
export const getProfile = (id: number) => apiFetch<CiProfile>(`/competitors/${id}`);
export const createCompetitor = (body: CompetitorInput) => apiFetch<{ id: number }>('/competitors', { method: 'POST', body });
export const updateCompetitor = (id: number, body: CompetitorInput) => apiFetch<{ id: number }>(`/competitors/${id}`, { method: 'PATCH', body });
export const deleteCompetitor = (id: number) => apiFetch<{ ok: boolean }>(`/competitors/${id}`, { method: 'DELETE' });
export const checkCompetitor = (id: number) => apiFetch<{ queued: boolean; reason?: string }>(`/competitors/${id}/check`, { method: 'POST' });
export const getSettings = () => apiFetch<CiSettings>('/competitors/settings');
export const saveSettings = (body: Partial<CiSettings>) => apiFetch<CiSettings>('/competitors/settings', { method: 'PATCH', body });
export const productHistory = (pid: number) =>
  apiFetch<{
    product: { id: number; title: string; image: string | null; momentum: Momentum; estLow: number; estHigh: number; estBasis: string };
    points: Array<{ at: string; price: number | null; compareAt: number | null; available: number; inventory: number | null; moved: boolean }>;
  }>(`/competitors/products/${pid}/history`);
export interface SwipeQuery {
  competitorId?: number;
  label?: string;
  angle?: string;
  saved?: boolean;
  active?: boolean;
  q?: string;
  sort?: 'strength' | 'newest' | 'days';
  page?: number;
}
export const listAds = (q: SwipeQuery, signal?: AbortSignal) =>
  apiFetch<{ rows: CiAd[]; total: number; page: number; pageSize: number; angles: string[] }>('/competitors/ads', {
    params: {
      ...(q.competitorId ? { competitorId: q.competitorId } : {}),
      ...(q.label ? { label: q.label } : {}),
      ...(q.angle ? { angle: q.angle } : {}),
      ...(q.saved ? { saved: '1' } : {}),
      ...(q.active != null ? { active: q.active ? '1' : '0' } : {}),
      ...(q.q ? { q: q.q } : {}),
      ...(q.sort ? { sort: q.sort } : {}),
      ...(q.page ? { page: q.page } : {}),
    },
    signal,
  });
export const saveAd = (id: number, saved: boolean) =>
  apiFetch<{ ok: boolean; saved: boolean }>(`/competitors/ads/${id}/save`, { method: 'POST', body: { saved } });
export const explainAd = (id: number) => apiFetch<AdBreakdown>(`/competitors/ads/${id}/breakdown`, { method: 'POST' });
export const getHeadToHead = (ids: number[]) => apiFetch<HeadToHead>('/competitors/head-to-head', { params: ids.length ? { ids: ids.join(',') } : {} });
export const getMarket = () => apiFetch<Market>('/competitors/market');
export const getSuggestions = () => apiFetch<Suggestion[]>('/competitors/suggestions');
export const runDiscovery = () => apiFetch<{ found: number; keywords: string[]; error: string | null }>('/competitors/suggestions/run', { method: 'POST' });
export const addSuggestion = (id: number) => apiFetch<{ id: number }>(`/competitors/suggestions/${id}/add`, { method: 'POST' });
export const ignoreSuggestion = (id: number) => apiFetch<{ ok: boolean }>(`/competitors/suggestions/${id}/ignore`, { method: 'POST' });
export const makeSummary = () => apiFetch<{ summary: string; moves: Array<{ title: string; why: string }> } | null>('/competitors/summary', { method: 'POST' });

// ── display helpers ────────────────────────────────────────────────────────

export const MOMENTUM_META: Record<Momentum, { label: string; tone: 'danger' | 'warn' | 'success' | 'info' | 'neutral' | 'violet'; hint: string }> = {
  hot: { label: 'Selling fast', tone: 'danger', hint: 'Stock moved in most readings this week' },
  rising: { label: 'Picking up', tone: 'warn', hint: 'More stock movement than the week before' },
  new: { label: 'New', tone: 'violet', hint: 'Added in the last 7 days' },
  steady: { label: 'Steady', tone: 'success', hint: 'Sells now and then' },
  slow: { label: 'Slow', tone: 'neutral', hint: 'Stock moved once this week' },
  dead: { label: 'Not moving', tone: 'neutral', hint: 'No stock movement this week' },
  unknown: { label: 'Learning', tone: 'info', hint: 'Not enough readings yet (needs a few days)' },
};

export const AD_LABEL_META: Record<AdLabel, { label: string; tone: 'success' | 'warn' | 'info' | 'neutral'; hint: string }> = {
  proven: { label: 'Proven', tone: 'success', hint: 'Running 30+ days — nobody keeps paying for a losing ad' },
  scaling: { label: 'Scaling', tone: 'warn', hint: 'Several copies or versions running at once' },
  testing: { label: 'Testing', tone: 'info', hint: 'New, not proven yet' },
  stopped: { label: 'Stopped', tone: 'neutral', hint: 'No longer running' },
};

export const ANGLE_LABEL: Record<string, string> = {
  price: 'Price',
  discount: 'Discount',
  quality: 'Quality',
  new_arrival: 'New arrival',
  bestseller: 'Bestseller',
  social_proof: 'Social proof',
  problem_solution: 'Problem → solution',
  lifestyle: 'Lifestyle',
  gift: 'Gift',
  urgency: 'Urgency',
  free_delivery: 'Free delivery',
  cod: 'Cash on delivery',
  bundle: 'Bundle',
  comparison: 'Comparison',
  founder_story: 'Founder story',
};

export const ALERT_LABEL: Record<AlertKind, string> = {
  new_product: 'New products',
  price_drop: 'Price cuts',
  sale_start: 'Products put on sale',
  sold_out: 'Products sold out',
  hot_product: 'Products starting to sell fast',
  new_ad: 'New ads',
  proven_ad: 'Ads that become proven (30+ days)',
  offer: 'New offers (free delivery, % off, banners)',
};

export const EVENT_META: Record<string, { tone: 'danger' | 'warn' | 'success' | 'info' | 'neutral' | 'violet'; label: string }> = {
  new_product: { tone: 'violet', label: 'New product' },
  removed: { tone: 'neutral', label: 'Removed' },
  price_drop: { tone: 'danger', label: 'Price cut' },
  price_rise: { tone: 'info', label: 'Price up' },
  sale_start: { tone: 'warn', label: 'Sale' },
  sale_end: { tone: 'neutral', label: 'Sale ended' },
  sold_out: { tone: 'neutral', label: 'Sold out' },
  restock: { tone: 'success', label: 'Restocked' },
  hot_product: { tone: 'danger', label: 'Selling fast' },
  new_ad: { tone: 'info', label: 'New ad' },
  proven_ad: { tone: 'success', label: 'Proven ad' },
  offer: { tone: 'warn', label: 'Offer' },
  tech: { tone: 'neutral', label: 'Tools' },
};

export const SPEND_BAND: Record<string, string> = { none: 'No ads', low: 'Low', mid: 'Medium', high: 'High' };

export const num = (v: number | null | undefined) => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));
export const pct = (v: number | null | undefined, digits = 0) => (v == null ? '—' : `${(v * 100).toFixed(digits)}%`);

/** Shown when a store's data can't give a sales estimate. */
export const NOISY_SALES_NOTE =
  'This store updates all its products at the same time (usually a stock or price sync app), so sales can\u2019t be estimated from its data. Prices, sales, new products and stock-outs are still tracked.';
