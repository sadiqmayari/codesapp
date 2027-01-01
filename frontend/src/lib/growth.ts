import type { SimCampaign } from '@/lib/growth-sim';
import { apiFetch } from '@/lib/api';
import type { Change, PreviewItem } from '@/lib/growth-manage';

/** Growth module API (owner/admin). Every read takes tenant-local days (YYYY-MM-DD). */

export type Model = 'first' | 'last' | 'lnd' | 'linear' | 'position' | 'decay';
export type CompareMode = 'prev' | 'yoy' | 'none';

export interface GrowthQuery {
  from: string;
  to: string;
  compare?: CompareMode;
  storeId?: number;
  model?: Model;
  win?: number;
}

export const MODEL_LABEL: Record<Model | 'platform', string> = {
  first: 'First click',
  last: 'Last click',
  lnd: 'Last non-direct',
  linear: 'Linear',
  position: 'Position-based',
  decay: 'Time decay',
  platform: 'Platform-reported',
};

export const CHANNEL_COLOR: Record<string, string> = {
  meta_ads: '#1877f2',
  whatsapp_ctwa: '#25d366',
  google_ads: '#ea4335',
  tiktok_ads: '#111827',
  snap_ads: '#eab308',
  influencer: '#7c3aed',
  email_sms: '#0891b2',
  organic_search: '#64748b',
  organic_social: '#a855f7',
  referral: '#d97706',
  direct: '#94a3b8',
  unknown: '#cbd5e1',
};

export interface MetricDef {
  id: string;
  label: string;
  unit: 'money' | 'ratio' | 'pct' | 'count' | 'days';
  higherIsBetter: boolean;
  formula: string;
  description: string;
}

export interface Catalog {
  metrics: MetricDef[];
  models: Model[];
  windows: number[];
  channels: Record<string, string>;
}

export interface KpiPair {
  value: number | null;
  prev: number | null;
}

export interface SeriesPoint {
  date: string;
  gross: number;
  net: number;
  realized: number;
  expected: number;
  spend: number;
  platformValue: number;
  orders: number;
  newCustomers: number;
  roas: number | null;
  prevNet: number | null;
  prevSpend: number | null;
}

export interface ChannelRow {
  channel: string;
  label: string;
  orders: number;
  net: number;
  expected: number;
  delivered: number;
  newCustomers: number;
  spend: number;
  paid: boolean;
  roas: number | null;
  expRoas: number | null;
}

export interface Overview {
  range: { from: string; to: string; days: number; granularity: 'day' | 'week' };
  compare: { from: string; to: string } | null;
  currency: string | null;
  store: 'mariadb' | 'clickhouse';
  generatedAt: string;
  coverage: { breakdownPct: number | null; unitsWithCostPct: number | null; shippingEstimatedPct: number | null };
  kpis: Record<string, KpiPair>;
  series: SeriesPoint[];
  lifecycle: Record<'placed' | 'cancelled' | 'unconfirmed' | 'confirmed' | 'in_transit' | 'delivered' | 'rto', { orders: number; value: number; gross: number }>;
  waterfall: Array<{ label: string; value: number; kind: 'total' | 'delta' }>;
  channels: ChannelRow[];
  anomalies: Array<{ date: string; metric: string; value: number; typical: number; direction: 'up' | 'down' }>;
}

export interface CampaignNode {
  level: 'campaign' | 'adset' | 'ad';
  id: string;
  /** Ad account it belongs to; null = known only from order links. */
  accountId?: number | null;
  platform: string;
  name: string;
  status: string | null;
  objective: string | null;
  dailyBudget: number | null;
  configuredStatus?: string | null;
  budgetOwner?: string | null;
  budgetType?: string | null;
  lifetimeBudget?: number | null;
  bidStrategy?: string | null;
  bidAmount?: number | null;
  roasFloor?: number | null;
  optimizationGoal?: string | null;
  thumb: string | null;
  matched: boolean;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  linkClicks: number;
  video3s: number;
  thruplay: number;
  platformPurchases: number;
  platformValue: number;
  messages: number;
  orders: number;
  net: number;
  expected: number;
  delivered: number;
  newCustomers: number;
  firstNet: number;
  lastNet: number;
  ctr: number | null;
  cpm: number | null;
  cpc: number | null;
  cpa: number | null;
  frequency: number | null;
  hookRate: number | null;
  holdRate: number | null;
  roas: number | null;
  expRoas: number | null;
  platformRoas: number | null;
  firstRoas: number | null;
  lastRoas: number | null;
  spark: number[];
  children: CampaignNode[];
}

export interface Campaigns {
  model: Model;
  win: number;
  currency: string | null;
  rows: CampaignNode[];
  accounts?: CampaignAccount[];
}

export interface CampaignAccount {
  id: number;
  platform: string;
  name: string;
  currency: string | null;
  storeId: number | null;
}

export interface Creative extends CampaignNode {
  campaign: string;
  fatigued: boolean;
  ctrTrend: { ctr: number; prevCtr: number; freq: number } | null;
}

export interface Attribution {
  win: number;
  models: Model[];
  channels: Array<{ channel: string; label: string; byModel: Partial<Record<Model, number>> }>;
  campaigns: Array<{ id: string; name: string; channel: string; byModel: Partial<Record<Model, number>> }>;
  journey: Array<{ from: string; to: string; orders: number; net: number }>;
  lag: Array<{ label: string; orders: number; pct: number }>;
  touches: Array<{ touches: number; orders: number }>;
  ctwa: { adClicks: number; chatsStarted: number; chatsInInbox: number; orders: number; delivered: number; deliveredValue: number };
  labels: Record<string, string>;
}

export interface ReconcileLine {
  spend: number;
  claimedOrders: number;
  claimedValue: number;
  orders: number;
  chatOrders: number;
  net: number;
  keptOrders: number;
  keptNet: number;
  gapOrders: number;
  claimedRoas: number | null;
  roas: number | null;
}

export interface Reconciliation {
  model: Model;
  win: number;
  currency: string | null;
  platforms: Array<ReconcileLine & {
    platform: string;
    campaigns: Array<ReconcileLine & { id: string | null; name: string; matched: boolean }>;
  }>;
  health: { orders: number; creditedOrders: number; balanced: boolean; noVisitPct: number | null; unmatchedPct: number | null };
}

export interface Customers {
  cohorts: Array<{ cohort: string; size: number; values: number[] }>;
  series: Array<{ date: string; newNet: number; returningNet: number; newOrders: number; returningOrders: number }>;
  newCustomers: number;
  returningShare: number;
  ncac: number | null;
  ltv90: number | null;
  ltvToCac: number | null;
  paybackDays: number | null;
}

export interface ForecastMetric {
  mtd: number;
  projected: { p10: number; p50: number; p90: number };
  lastMonthTotal: number;
  lastMonthToDate: number;
  recentPerDay: number;
  /** What this same forecast would have said on this day of past months. */
  past: { dayOfMonth: number; months: Array<{ month: string; said: number; actual: number; errorPct: number }>; avgErrorPct: number | null };
  daily: Array<{ date: string; mid: number; lo: number; hi: number }>;
}

export interface Forecast {
  today: string;
  month: string;
  monthStart: string;
  monthEnd: string;
  currency: string | null;
  /** Net = open orders counted at the share that usually gets delivered. */
  actual: Array<{ date: string; net: number; spend: number; gross: number }>;
  net: ForecastMetric;
  /** This month's net as the other pages show it, before returns still to come. */
  netBeforeReturns: number;
  spend: ForecastMetric;
  gross: ForecastMetric;
  simulator: { running: SimCampaign[]; stopped: SimCampaign[]; /** Includes ad accounts not linked to a store. */ shared: boolean };
  breakEvenRoas: number | null;
  /** Delivery share check: settled weeks, day-0 prediction vs actual net. */
  calibration?: { weeks: Array<{ week: string; predicted: number; actual: number; errorPct: number | null }>; errorPct: number | null; settleDays: number } | null;
}

export interface SalesTarget {
  month: string;
  storeId: number | null;
  netSalesTarget: number | null;
  ordersTarget: number | null;
  adBudget: number | null;
  updatedAt: string | null;
}

export interface TargetPacing {
  target: number;
  soFar: number;
  daysLeft: number;
  needPerDay: number;
  recentPerDay: number;
  projected: { p10: number; p50: number; p90: number };
  gap: number;
  chance: number;
  status: 'on_track' | 'at_risk' | 'off_track';
}

export interface TargetStatus {
  target: SalesTarget;
  current: boolean;
  actual: { net: number; expected: number; gross: number } | null;
  pacing: TargetPacing | null;
}

export interface TargetCoach extends TargetStatus {
  currency?: string | null;
  levers: Array<{ id: string; title: string; detail: string; impact: number | null; link?: string }>;
  closes?: number;
  plan: { source: 'ai' | 'rules'; text: string } | null;
  generatedAt?: string;
}

export interface Opportunity {
  id: string;
  kind: 'scale' | 'cut' | 'fatigue' | 'geo' | 'capi' | 'data' | 'setup';
  severity: 'good' | 'bad' | 'warn' | 'info';
  title: string;
  detail: string;
  impact: number | null;
  impactLabel: string;
  entityId?: string;
  action?:
    | { kind: 'scale'; campaignId: string; pct: number; label: string }
    | { kind: 'patch'; level: 'campaign' | 'adset' | 'ad'; entityId: string; patch: { status: 'PAUSED' }; label: string };
}

export interface Brief {
  source: 'ai' | 'rules';
  headline: string;
  body: string;
  actions: Array<{ label: string; tone: 'good' | 'bad' | 'warn' | 'info' }>;
  generatedAt: string;
}

export interface ChartSpec {
  type: 'line' | 'bar';
  title: string;
  x: string[];
  series: Array<{ name: string; data: number[] }>;
}

export interface AdAccount {
  id: number;
  platform: 'meta' | 'google' | 'tiktok' | 'snap';
  externalId: string;
  name: string | null;
  currency: string | null;
  timezone: string | null;
  storeId: number | null;
  status: string;
  usingOverrideToken: boolean;
  capiEnabled: boolean;
  capiDatasetId: string | null;
  syncIntervalMin: number | null;
  connectedAt: string;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  health: 'ok' | 'error' | 'pending' | 'paused';
  currencyMismatch: boolean;
  timezoneMismatch: boolean;
}

export interface Accounts {
  baseCurrency: string | null;
  platforms: Array<{ platform: AdAccount['platform']; label: string; available: boolean }>;
  accounts: AdAccount[];
}

export interface GrowthStatus {
  store: 'mariadb' | 'clickhouse';
  clickhouse: { enabled: boolean; healthy: boolean; mirroredCompanies: number };
  dataVersion: number;
  facts: { orders: number; lastBuiltAt: string | null };
  touchpoints: number;
}

const qs = (q: GrowthQuery) => {
  const p: Record<string, string> = { from: q.from, to: q.to };
  if (q.compare) p.compare = q.compare;
  if (q.storeId) p.storeId = String(q.storeId);
  if (q.model) p.model = q.model;
  if (q.win) p.win = String(q.win);
  return p;
};

type Opt = { signal?: AbortSignal };

export interface GoogleAdsPickRow {
  customerId: string;
  name: string | null;
  currency: string | null;
  timezone: string | null;
  loginCustomerId: string | null;
  managerName: string | null;
  isManager: boolean;
  testAccount: boolean;
}

export interface YoutubePickChannel {
  id: string;
  title: string | null;
  handle: string | null;
  thumb: string | null;
  subscribers: number;
  videos: number;
}

export interface GoogleExchange {
  pickId: string;
  purpose: 'ads' | 'youtube';
  email: string | null;
  accounts: GoogleAdsPickRow[];
  channels: YoutubePickChannel[];
}

export interface YoutubeChannelRow {
  id: number;
  channelId: string;
  title: string | null;
  handle: string | null;
  thumb: string | null;
  status: string;
  subscribers: number;
  views: number;
  videos: number;
  lastSuccessAt: string | null;
  lastError: string | null;
  connectedAt: string;
  videosInAds: number;
  adAccounts: Array<{ accountId: number; name: string | null; ads: number; videos: number }>;
}

export interface YoutubeChannels {
  available: boolean;
  channels: YoutubeChannelRow[];
  unconnectedAdVideos: number;
}

export interface YoutubeOverview {
  from: string;
  to: string;
  channels: Array<{ id: number; title: string | null; handle: string | null; subscribers: number; views: number; videos: number; thumb: string | null }>;
  organic: { views: number; watchHours: number; subsNet: number; likes: number; comments: number };
  organicPrev: { views: number; watchHours: number; subsNet: number; likes: number; comments: number };
  ads: { spend: number; impressions: number; views: number; purchases: number; videos: number; cpv: number | null; viewRate: number | null };
  adsPrev: { spend: number; impressions: number; views: number; purchases: number; videos: number; cpv: number | null; viewRate: number | null };
  trend: Array<{ date: string; organic: number; ads: number; adSpend: number }>;
  topVideos: Array<{
    videoId: string; title: string | null; thumb: string | null; publishedAt: string | null; views: number; likes: number; comments: number;
    usedInAds: boolean; ads: number; adSpend: number; adViews: number; viewRate: number | null; cpv: number | null; purchases: number; net: number;
  }>;
}

/** Growth Explore (POST /growth/explore) — any metric × breakdown × period. */
export interface ExploreColumn {
  id: string;
  label: string;
  kind: 'dim' | 'metric';
  format?: 'money' | 'count' | 'ratio' | 'pct';
  lowerBetter?: boolean;
}
export interface ExploreResult {
  currency: string | null;
  range: { from: string; to: string };
  compareRange: { from: string; to: string } | null;
  model: string;
  win: number;
  columns: ExploreColumn[];
  rows: Array<{ labels: string[]; keys: string[]; values: Record<string, number | null>; prev?: Record<string, number | null> }>;
  total: { values: Record<string, number | null>; prev?: Record<string, number | null> };
  matched: number;
  truncated: boolean;
  notes: string[];
}

/** An ad change Ask Growth proposes — the person reviews it and publishes it themselves. */
export interface AskProposal {
  reason: string;
  changes: Change[];
  startsSpend: boolean;
  preview: PreviewItem[];
  refused: Array<{ change: Change; error: string }>;
}

export const growthApi = {
  explore: (spec: Record<string, unknown>) => apiFetch<ExploreResult>('/growth/explore', { method: 'POST', body: spec }),
  catalog: () => apiFetch<Catalog>('/growth/catalog'),
  status: () => apiFetch<GrowthStatus>('/growth/status'),
  overview: (q: GrowthQuery, o: Opt = {}) => apiFetch<Overview>('/growth/overview', { params: qs(q), ...o }),
  campaigns: (q: GrowthQuery, o: Opt = {}) => apiFetch<Campaigns>('/growth/campaigns', { params: qs(q), ...o }),
  creatives: (q: GrowthQuery, o: Opt = {}) =>
    apiFetch<{ model: Model; currency: string | null; rows: Creative[] }>('/growth/creatives', { params: qs(q), ...o }),
  attribution: (q: GrowthQuery, o: Opt = {}) => apiFetch<Attribution>('/growth/attribution', { params: qs(q), ...o }),
  reconciliation: (q: GrowthQuery, o: Opt = {}) => apiFetch<Reconciliation>('/growth/reconciliation', { params: qs(q), ...o }),
  customers: (q: GrowthQuery, o: Opt = {}) => apiFetch<Customers>('/growth/customers', { params: qs(q), ...o }),
  forecast: (storeId?: number) => apiFetch<Forecast>('/growth/forecast', { params: storeId ? { storeId: String(storeId) } : {} }),
  opportunities: (q: GrowthQuery, o: Opt = {}) => apiFetch<Opportunity[]>('/growth/opportunities', { params: qs(q), ...o }),
  brief: (q: GrowthQuery, o: Opt = {}) => apiFetch<Brief>('/growth/brief', { params: qs(q), ...o }),
  ask: (q: GrowthQuery, question: string, history: Array<{ role: 'user' | 'assistant'; text: string }>) =>
    apiFetch<{ answer: string; chart: ChartSpec | null; table: ExploreResult | null; proposal: AskProposal | null }>('/growth/ask', {
      method: 'POST',
      body: { ...qs(q), ...(q.storeId ? { storeId: q.storeId } : {}), ...(q.win ? { win: q.win } : {}), question, history },
    }),
  accounts: () => apiFetch<Accounts>('/growth/accounts'),
  connect: (body: { platform: string; externalId: string; token?: string; storeId?: number | null }) =>
    apiFetch<AdAccount>('/growth/accounts', { method: 'POST', body }),
  updateAccount: (id: number, body: Partial<{ syncIntervalMin: number | null; storeId: number | null; token: string | null; capiEnabled: boolean; capiDatasetId: string | null }>) =>
    apiFetch('/growth/accounts/' + id, { method: 'PATCH', body }),
  disconnect: (id: number) => apiFetch('/growth/accounts/' + id, { method: 'DELETE' }),
  metaOAuthConfig: () =>
    apiFetch<{ available: boolean; appId: string | null; configId: string | null; sdkVersion: string }>('/growth/meta/oauth/config'),
  metaExchange: (code: string) =>
    apiFetch<{ pickId: string; accounts: MetaAdAccountChoice[]; canManage: boolean; missing: string[] }>('/growth/meta/oauth/exchange', { method: 'POST', body: { code } }),
  metaConnect: (body: { pickId: string; accountIds: string[]; storeId?: number | null }) =>
    apiFetch<{ connected: number; failed: Array<{ accountId: string; error: string }> }>('/growth/meta/oauth/connect', { method: 'POST', body }),
  tiktokAuthUrl: () => apiFetch<{ url: string; redirectUri: string }>('/growth/tiktok/oauth/url', { method: 'POST' }),
  tiktokExchange: (authCode: string, state: string) =>
    apiFetch<{ pickId: string; advertisers: Array<{ id: string; name: string | null }> }>('/growth/tiktok/oauth/exchange', { method: 'POST', body: { authCode, state } }),
  tiktokConnect: (body: { pickId: string; advertiserIds: string[]; storeId?: number | null }) =>
    apiFetch<{ connected: number; failed: Array<{ advertiserId: string; error: string }> }>('/growth/tiktok/oauth/connect', { method: 'POST', body }),
  googleAuthUrl: (purpose: 'ads' | 'youtube') =>
    apiFetch<{ url: string; redirectUri: string }>('/growth/google/oauth/url', { method: 'POST', body: { purpose } }),
  googleExchange: (code: string, state: string) =>
    apiFetch<GoogleExchange>('/growth/google/oauth/exchange', { method: 'POST', body: { code, state } }),
  googleConnect: (body: { pickId: string; customerIds: string[]; storeId?: number | null }) =>
    apiFetch<{ connected: number; failed: Array<{ customerId: string; error: string }> }>('/growth/google/oauth/connect', { method: 'POST', body }),
  youtubeConnect: (body: { pickId: string; channelIds: string[] }) =>
    apiFetch<{ connected: number; failed: Array<{ channelId: string; error: string }> }>('/growth/youtube/connect', { method: 'POST', body }),
  youtubeChannels: () => apiFetch<YoutubeChannels>('/growth/youtube/channels'),
  youtubeDisconnect: (id: number) => apiFetch('/growth/youtube/channels/' + id, { method: 'DELETE' }),
  youtubeSync: () => apiFetch<{ started: number }>('/growth/youtube/sync', { method: 'POST' }),
  youtubeOverview: (q: { from: string; to: string; channelId?: number | null }, o: Opt = {}) =>
    apiFetch<YoutubeOverview>('/growth/youtube/overview', { params: { from: q.from, to: q.to, ...(q.channelId ? { channelId: String(q.channelId) } : {}) }, ...o }),
  syncAccount: (id: number) => apiFetch('/growth/accounts/' + id + '/sync', { method: 'POST' }),
  syncToday: () => apiFetch<{ started: number; accounts: number }>('/growth/sync/today', { method: 'POST' }),
  syncAll: () => apiFetch<{ started: true; accounts: number }>('/growth/sync', { method: 'POST' }),
  rebuild: () => apiFetch('/growth/rebuild', { method: 'POST' }),
  backfillAttribution: () => apiFetch<{ enqueued: number }>('/growth/backfill/attribution', { method: 'POST' }),
  backfillFinancials: () => apiFetch('/growth/backfill/financials', { method: 'POST' }),
  syncCogs: () => apiFetch('/growth/cogs/sync', { method: 'POST' }),
  target: (month: string, storeId?: number | null) =>
    apiFetch<TargetStatus>('/growth/targets', { params: { month, ...(storeId ? { storeId } : {}) } }),
  setTarget: (body: { month: string; storeId?: number | null; netSalesTarget: number | null }) =>
    apiFetch<TargetStatus>('/growth/targets', { method: 'PUT', body }),
  coach: (month: string, storeId?: number | null) =>
    apiFetch<TargetCoach>('/growth/targets/coach', { params: { month, ...(storeId ? { storeId } : {}) } }),
  financialsCoverage: () => apiFetch<{ total: number; missing: number; pct: number }>('/growth/backfill/financials'),
};

export const SYNC_INTERVALS: Array<[number | null, string]> = [
  [null, 'Every 4 hours (default)'],
  [30, 'Every 30 minutes'],
  [60, 'Every hour'],
  [120, 'Every 2 hours'],
  [360, 'Every 6 hours'],
  [720, 'Every 12 hours'],
  [1440, 'Once a day'],
];

/** One ad account offered after "Connect with Facebook". */
export interface MetaAdAccountChoice {
  id: string;
  name: string | null;
  currency: string | null;
  timezone: string | null;
  business: string | null;
  status: string | null;
  active: boolean;
}

/** Growth rules — a plain-language rule the AI compiles once; code checks it on a schedule. */
export interface RuleSpec {
  periodDays: number;
  metrics: string[];
  by: string[];
  filters: Array<{ dim: string; values: string[]; exclude?: boolean }>;
  having: Array<{ metric: string; op: '<' | '<=' | '>' | '>='; value: number }>;
  model: string;
  win: number;
  action: { type: 'alert' } | { type: 'pause' } | { type: 'scale'; pct: number };
}
export interface RuleCheck {
  result: ExploreResult;
  matched: number;
  changes: number;
}
export interface CompiledRule {
  name: string;
  summary: string;
  described: string;
  spec: RuleSpec;
  preview: RuleCheck;
}
export interface GrowthRule {
  id: number;
  name: string;
  text: string;
  summary: string | null;
  described: string;
  spec: RuleSpec;
  storeId: number | null;
  checkEveryMin: number;
  cooldownHours: number;
  notifyEmail: boolean;
  enabled: boolean;
  lastCheckedAt: string | null;
  lastFiredAt: string | null;
  lastMatched: number | null;
  lastError: string | null;
  createdAt: string;
}
export interface RuleEvent {
  id: number;
  ruleId: number;
  ruleName: string;
  firedAt: string;
  matched: number;
  result: ExploreResult;
  proposal: AskProposal | null;
  status: 'open' | 'published' | 'dismissed';
  handledAt: string | null;
}

export const growthRulesApi = {
  compile: (text: string, storeId?: number) =>
    apiFetch<CompiledRule>('/growth/rules/compile', { method: 'POST', body: { text, ...(storeId ? { storeId } : {}) } }),
  list: () => apiFetch<GrowthRule[]>('/growth/rules'),
  create: (body: { name: string; text: string; summary?: string; spec: RuleSpec; storeId?: number | null; checkEveryMin: number; cooldownHours: number; notifyEmail: boolean }) =>
    apiFetch<GrowthRule>('/growth/rules', { method: 'POST', body }),
  update: (id: number, body: Partial<Pick<GrowthRule, 'name' | 'enabled' | 'checkEveryMin' | 'cooldownHours' | 'notifyEmail'>>) =>
    apiFetch<GrowthRule>(`/growth/rules/${id}`, { method: 'PATCH', body }),
  remove: (id: number) => apiFetch<{ ok: boolean }>(`/growth/rules/${id}`, { method: 'DELETE' }),
  run: (id: number) => apiFetch<{ matched: number; fired: boolean; eventId: number | null; error?: string }>(`/growth/rules/${id}/run`, { method: 'POST' }),
  events: (status?: string) => apiFetch<{ open: number; rows: RuleEvent[] }>('/growth/rules/events', { params: status ? { status } : {} }),
  setEvent: (id: number, status: RuleEvent['status']) => apiFetch<{ ok: boolean }>(`/growth/rules/events/${id}`, { method: 'PATCH', body: { status } }),
};

/** Growth playbooks — saved routines of report/rule steps, run on a schedule or on demand. */
export type PlaybookSchedule = { every: 'manual' } | { every: 'daily'; hour: number } | { every: 'weekly'; dow: number; hour: number };
export interface PlaybookStep {
  title: string;
  spec: RuleSpec;
  described: string;
}
export interface Playbook {
  id: number;
  name: string;
  text: string;
  steps: PlaybookStep[];
  schedule: PlaybookSchedule;
  scheduleText: string;
  storeId: number | null;
  notifyEmail: boolean;
  enabled: boolean;
  templateKey: string | null;
  lastRunAt: string | null;
  lastError: string | null;
  createdAt: string;
}
export interface PlaybookTemplate {
  key: string;
  name: string;
  schedule: PlaybookSchedule;
  scheduleText: string;
  text: string;
}
export interface PlaybookRunStep {
  title: string;
  described: string;
  isRule: boolean;
  action: string;
  matched: number;
  result: ExploreResult | null;
  error?: string;
}
export interface PlaybookRun {
  id: number;
  playbookId: number;
  playbookName: string;
  startedAt: string;
  finishedAt: string | null;
  trigger: 'manual' | 'schedule';
  summary: string | null;
  steps: PlaybookRunStep[];
  proposal: AskProposal | null;
  status: 'open' | 'published' | 'dismissed';
  handledAt: string | null;
}

export const growthPlaybooksApi = {
  templates: () => apiFetch<PlaybookTemplate[]>('/growth/playbooks/templates'),
  compile: (text: string) => apiFetch<{ name: string; steps: PlaybookStep[]; skipped: string[] }>('/growth/playbooks/compile', { method: 'POST', body: { text } }),
  list: () => apiFetch<Playbook[]>('/growth/playbooks'),
  create: (body: { name: string; text: string; steps: Array<{ title: string; spec: RuleSpec }>; schedule: PlaybookSchedule; storeId?: number | null; notifyEmail: boolean; templateKey?: string }) =>
    apiFetch<Playbook>('/growth/playbooks', { method: 'POST', body }),
  update: (id: number, body: Partial<{ name: string; enabled: boolean; schedule: PlaybookSchedule; notifyEmail: boolean }>) =>
    apiFetch<Playbook>(`/growth/playbooks/${id}`, { method: 'PATCH', body }),
  remove: (id: number) => apiFetch<{ ok: boolean }>(`/growth/playbooks/${id}`, { method: 'DELETE' }),
  run: (id: number) => apiFetch<{ runId: number; summary: string; changes: number } | null>(`/growth/playbooks/${id}/run`, { method: 'POST' }),
  runs: (q: { playbookId?: number; status?: string } = {}) =>
    apiFetch<PlaybookRun[]>('/growth/playbooks/runs', { params: Object.fromEntries(Object.entries(q).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])) }),
  setRun: (id: number, status: PlaybookRun['status']) => apiFetch<{ ok: boolean }>(`/growth/playbooks/runs/${id}`, { method: 'PATCH', body: { status } }),
};
