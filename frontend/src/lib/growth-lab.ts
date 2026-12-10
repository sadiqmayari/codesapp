import { apiFetch } from '@/lib/api';

export type GlRole = 'strategist' | 'producer' | 'ads' | 'social' | 'crm' | 'seo' | 'radar';
export type Autonomy = 'suggest' | 'approve' | 'auto';

export const ROLE_LABEL: Record<GlRole, string> = {
  strategist: 'Strategist',
  producer: 'Producer',
  ads: 'Media buyer',
  social: 'Social',
  crm: 'CRM',
  seo: 'SEO / GEO',
  radar: 'Competitor radar',
};

export const ROLE_HINT: Record<GlRole, string> = {
  strategist: 'Weekly plan, 90-day sprint pacing, launch steps',
  producer: 'Videos (avatar, product, photo motion) and images',
  ads: 'Scale winners, pause losers, the Growth wallet',
  social: 'Facebook + Instagram posts and reels',
  crm: 'WhatsApp broadcasts to customer groups',
  seo: 'Product pages, FAQ and blog articles for Google + AI search',
  radar: 'Competitor ads, prices, launches and a weekly brief',
};

export const KIND_LABEL: Record<string, string> = {
  plan: 'Weekly plan',
  post: 'Post',
  video: 'Video',
  image: 'Image',
  ad_test: 'Ad test',
  ad_scale: 'Budget up',
  ad_cut: 'Pause',
  ad_patch: 'Ad change',
  broadcast: 'WhatsApp broadcast',
  seo_product: 'Product page',
  seo_page: 'Page',
  seo_article: 'Blog article',
  offer: 'Offer',
  brief: 'Competitor brief',
  launch_step: 'Launch step',
};

export interface GlBrand {
  name: string;
  oneLiner: string;
  audience: string;
  voice: string;
  usps: string[];
  bannedWords: string[];
  neverDo: string[];
  languages: string[];
  colors: string[];
  logoWebPath: string | null;
  avatarId: string | null;
  voiceId: string | null;
  visualStyle: string;
  category: string;
  pricePoint: string;
  cities: string[];
}

export interface GlSettings {
  enabled: boolean;
  autonomy: Record<GlRole, Autonomy>;
  guardrails: { maxBudgetStepPct: number; maxDailySpend: number; maxWeeklyNewSpend: number; maxDiscountPct: number; broadcastGapDays: number; maxPostsPerDay: number };
  monthlyGenCapCents: number;
  planDay: number;
  planHour: number;
  postTimes: string[];
  videosPerWeek: number;
  imagesPerWeek: number;
  postsPerWeek: number;
}

export interface GlWallet {
  enabled: boolean;
  budget: number;
  monthlyCeiling: number;
  reinvestPct: number;
  mode: 'auto' | 'approve';
  currency: string;
  accountId: number | null;
  campaignId: string | null;
  startedAt: string | null;
}

export interface GlAction {
  id: number;
  role: GlRole;
  kind: string;
  title: string;
  payload: Record<string, unknown> | null;
  checks: { ok: boolean; problems: string[] } | null;
  status: 'proposed' | 'approved' | 'running' | 'done' | 'failed' | 'rejected' | 'undone';
  autonomy: string;
  ask_reason: string | null;
  links: Record<string, unknown> | null;
  outcome: Record<string, unknown> | null;
  error: string | null;
  created_at: string;
  executed_at: string | null;
}

export interface LaunchStep {
  key: string;
  label: string;
  auto: boolean;
  done: boolean;
  at: string | null;
}

export interface GlOverview {
  profile: {
    brand: GlBrand;
    settings: GlSettings;
    launch: { enabled: boolean; intake: Record<string, string>; done: Record<string, string> };
    sprint: { enabled: boolean; startDate: string | null; monthlyTarget: number };
    wallet: GlWallet;
    lastRunAt: string | null;
    timezone: string;
    companyName: string;
  };
  today: string;
  facts: null | {
    kpis: Record<string, { value: number | null; prev: number | null }>;
    products: Array<{ variantId: string; title: string; units: number; price: number | null; available: number | null }>;
    segments: Array<{ id: number; name: string; count: number }>;
    channels: { metaPages: number; instagram: number; adAccounts: number; marketingTemplates: number; whatsapp: boolean };
    currency: string;
  };
  plan: null | {
    id: number;
    week: string;
    status: string;
    summary: string | null;
    goals: Array<{ metric: string; value: string; why: string }> | null;
    tasks: Array<{ id: number; role: GlRole; kind: string; title: string; status: string; error: string | null; action_id: number | null }>;
  };
  waiting: number;
  usage: { period: string; spentMicros: number; capCents: number; byProvider: Array<{ provider: string; costMicros: number; units: number }> };
  providers: { elevenlabs: boolean; heygen: boolean; higgsfield: boolean; openai: boolean; adLibrary: boolean };
  team: Array<{ role: GlRole; label: string; autonomy: Autonomy; waiting: number; done: number; failed: number; running: number }>;
  recent: Array<{ id: number; role: GlRole; kind: string; title: string; status: string; updated_at: string }>;
  sprint: null | { day: number; week: number; phase: string; focus: string; target: number; pace: { status: string; ratio: number | null; neededPerDay: number | null } | null };
  launch: null | { current: string | null; pct: number; stages: Array<{ key: string; title: string; total: number; complete: number; steps: LaunchStep[] }> };
  walletPlan: null | { creatives: number; ads: number; creativeCount: number; cheapPath: boolean; dailyAdBudget: number; testDays: number };
  currency: string;
}

export const getOverview = () => apiFetch<GlOverview>('/growth-lab/overview');
export const patchProfile = (part: 'brand' | 'settings' | 'launch' | 'sprint' | 'wallet', data: Record<string, unknown>) =>
  apiFetch<GlOverview>(`/growth-lab/profile/${part}`, { method: 'PATCH', body: { data } });
export const runNow = () => apiFetch<{ queued: boolean }>('/growth-lab/run', { method: 'POST' });
export const draftNow = (body: { kind: string; variantId?: string; angle?: string; style?: string; segmentId?: number; note?: string }) =>
  apiFetch<{ status: string; reason?: string }>('/growth-lab/draft', { method: 'POST', body });

export const listActions = (q: { status?: string; role?: string; kind?: string; page?: number }) => {
  const p = new URLSearchParams();
  Object.entries(q).forEach(([k, v]) => v != null && v !== '' && p.set(k, String(v)));
  return apiFetch<{ rows: GlAction[]; total: number; page: number; waiting: number }>(`/growth-lab/actions?${p}`);
};
export const approveAction = (id: number, edits?: Record<string, unknown>) => apiFetch<GlAction>(`/growth-lab/actions/${id}/approve`, { method: 'POST', body: { edits } });
export const rejectAction = (id: number, reason?: string) => apiFetch<GlAction>(`/growth-lab/actions/${id}/reject`, { method: 'POST', body: { reason } });
export const undoAction = (id: number) => apiFetch<GlAction>(`/growth-lab/actions/${id}/undo`, { method: 'POST' });
export const retryAction = (id: number) => apiFetch<GlAction>(`/growth-lab/actions/${id}/retry`, { method: 'POST' });

export interface GlAsset {
  id: number;
  kind: 'video' | 'image';
  concept: string | null;
  status: string;
  outputs: { files?: Array<{ webPath: string; aspect: string; type: 'image' | 'video' }> } | null;
  qa: { ok: boolean; problems: string[] } | null;
  error: string | null;
  cost_micros: number;
  created_at: string;
}
export const listAssets = (page = 1) => apiFetch<{ rows: GlAsset[]; total: number; page: number }>(`/growth-lab/assets?page=${page}`);
export const retryAsset = (id: number) => apiFetch<{ ok: boolean } | null>(`/growth-lab/assets/${id}/retry`, { method: 'POST' });

export interface LabRow {
  id: number;
  source: 'own' | 'competitor';
  ref_id: string;
  name: string | null;
  thumb: string | null;
  metrics: Record<string, number | null> | null;
  tags: Record<string, string> | null;
  score: number | null;
  verdict: string | null;
}
export const getLab = () => apiFetch<{ own: LabRow[]; competitor: LabRow[]; recipe: Learning[] }>('/growth-lab/lab');
export const runLab = () => apiFetch<{ queued: boolean }>('/growth-lab/lab/run', { method: 'POST' });

export interface Competitor {
  id: number;
  name: string;
  fb_page: string | null;
  ig_handle: string | null;
  tiktok_handle: string | null;
  website: string | null;
  shopify_domain: string | null;
  notes: string | null;
  active: boolean;
  last_checked_at: string | null;
  last_error: string | null;
  activeAds: number;
}
export const listCompetitors = () => apiFetch<{ rows: Competitor[]; adLibrary: boolean }>('/growth-lab/competitors');
export const saveCompetitor = (c: Partial<Competitor> & { name: string }, id?: number) =>
  apiFetch<Competitor>(id ? `/growth-lab/competitors/${id}` : '/growth-lab/competitors', {
    method: id ? 'PATCH' : 'POST',
    body: { name: c.name, fbPage: c.fb_page ?? undefined, igHandle: c.ig_handle ?? undefined, tiktokHandle: c.tiktok_handle ?? undefined, website: c.website ?? undefined, shopifyDomain: c.shopify_domain ?? undefined, notes: c.notes ?? undefined, active: c.active },
  });
export const deleteCompetitor = (id: number) => apiFetch<{ ok: boolean }>(`/growth-lab/competitors/${id}`, { method: 'DELETE' });
export const checkCompetitor = (id: number) => apiFetch<{ ok: boolean; errors: string[] }>(`/growth-lab/competitors/${id}/check`, { method: 'POST' });
export const competitorDetail = (id: number) =>
  apiFetch<{
    competitor: Competitor;
    ads: Array<{ id: number; body: string | null; title: string | null; media: { images?: string[]; thumbs?: string[] } | null; started_at: string | null; active: boolean }>;
    latest: { day: string; products: Array<{ title: string; price: number | null; compareAt: number | null }> } | null;
  }>(`/growth-lab/competitors/${id}`);
export const getBrief = () => apiFetch<null | { at: string; summary?: string; moves?: Array<{ title: string; why: string; role: string }> }>('/growth-lab/competitors/brief');
export const briefNow = () => apiFetch<{ queued: boolean }>('/growth-lab/competitors/brief', { method: 'POST' });

export interface Learning {
  id: number;
  kind: 'lesson' | 'recipe' | 'never_do';
  text: string;
  confidence: number;
  pinned: boolean;
  source: string;
  expires_at: string | null;
}
export const listLearnings = () => apiFetch<Learning[]>('/growth-lab/learnings');
export const addLearning = (kind: 'lesson' | 'never_do', text: string) => apiFetch<Learning>('/growth-lab/learnings', { method: 'POST', body: { kind, text } });
export const editLearning = (id: number, d: { text?: string; pinned?: boolean }) => apiFetch<Learning>(`/growth-lab/learnings/${id}`, { method: 'PATCH', body: d });
export const deleteLearning = (id: number) => apiFetch<{ ok: boolean }>(`/growth-lab/learnings/${id}`, { method: 'DELETE' });

export const getWallet = () => apiFetch<{ wallet: GlWallet; latest: Record<string, number> | null; entries: Array<{ id: number; kind: string; amount: number; note: string | null; at: string }> }>('/growth-lab/wallet');
export const walletCampaigns = () => apiFetch<{ currency: string; campaigns: Array<{ id: string; name: string; status: string | null; spend30: number; platform: string; dailyBudget: number | null }> }>('/growth-lab/wallet/campaigns');
export const getLibrary = () =>
  apiFetch<{ avatars: Array<{ id: string; name: string; preview: string | null; gender: string | null }>; voices: Array<{ id: string; name: string; labels: Record<string, string>; previewUrl: string | null }> }>('/growth-lab/library');

export const usd = (micros: number) => `$${(micros / 1e6).toFixed(2)}`;
