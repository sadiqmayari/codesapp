import { apiFetch } from '@/lib/api';

/** Growth > Posts: the tenant's Instagram posts, run as ads on Instagram + Facebook. */
export type PostMetric = 'saves' | 'shares' | 'reach' | 'comments' | 'likes';
export type AdState = 'live' | 'review' | 'rejected' | 'off' | 'ended';
export type RunMode = 'campaign' | 'adset' | 'existing';

export interface PostAd {
  id: string;
  state: AdState;
  note: string | null;
  adset: string | null;
  campaign: string | null;
  spend: number;
  net: number;
  orders: number;
}

export interface GrowthPost {
  id: number;
  kind: 'reel' | 'video' | 'photo' | 'carousel';
  caption: string | null;
  permalink: string | null;
  thumb: string | null;
  postedAt: string;
  numbers: Record<PostMetric, number | null>;
  lift: Record<PostMetric, number | null>;
  best: { metric: PostMetric; times: number } | null;
  boostable: boolean | null;
  skipped: boolean;
  state: AdState | 'none';
  ads: PostAd[];
  spend: number;
  roas: number | null;
}

export interface PostSetAd {
  id: string;
  name: string | null;
  thumb: string | null;
  on: boolean;
  state: AdState;
  roas: number | null;
  spend: number;
  postId: number | null;
}

export interface PostSet {
  id: string;
  name: string | null;
  on: boolean;
  dailyBudget: number | null;
  website: boolean;
  roas: number | null;
  spend: number;
  orders: number;
  tired: boolean;
  ads: PostSetAd[];
}

export interface PostCampaign {
  id: string;
  name: string | null;
  on: boolean;
  objective: string | null;
  sharedBudget: boolean;
  dailyBudget: number | null;
  roas: number | null;
  spend: number;
  canAddSet: boolean;
  isNew: boolean;
  sets: PostSet[];
}

export interface PostsPage {
  accounts: Array<{ id: number; name: string }>;
  account: { id: number; name: string; currency: string | null; username: string | null; syncedAt: string | null; error: string | null } | null;
  currency?: string | null;
  bestSetId?: string | null;
  posts: GrowthPost[];
  campaigns: PostCampaign[];
}

export interface PostOptions {
  pixels: Array<{ id: string; name: string }>;
  riskyCities: Array<{ key: string; name: string; rate: number; lostMonthly: number }>;
  audiences: Array<{ id: string; name: string; lookalike: boolean }>;
  defaultUrl: string;
}

export interface RunPostsInput {
  accountId: number;
  items: Array<{ postId: number; url: string }>;
  mode: RunMode;
  name?: string;
  goal?: 'sales' | 'traffic';
  pixelId?: string | null;
  campaignId?: string;
  adsetId?: string;
  budget?: number | null;
  audienceId?: string | null;
  audienceName?: string | null;
  excludeAudienceId?: string | null;
  excludeCities?: Array<{ key: string; name: string }>;
  cta: string;
  watch?: boolean;
}

export interface RunPostsResult {
  logId: number;
  campaignId: string | null;
  adsetId: string | null;
  ads: Array<{ postId: number; adId: string }>;
  failed: Array<{ postId: number; error: string }>;
  watching: boolean;
}

export const postsApi = {
  list: (accountId: number | null, signal?: AbortSignal) => apiFetch<PostsPage>('/growth/posts', { params: accountId ? { accountId } : {}, signal }),
  options: (accountId: number) => apiFetch<PostOptions>('/growth/posts/options', { params: { accountId } }),
  sync: (accountId: number) => apiFetch<{ started: boolean }>('/growth/posts/sync', { method: 'POST', body: { accountId } }),
  run: (body: RunPostsInput) => apiFetch<RunPostsResult>('/growth/posts/run', { method: 'POST', body }),
  skip: (id: number, skip: boolean) => apiFetch<{ ok: true }>(`/growth/posts/${id}`, { method: 'PATCH', body: { skip } }),
};

export const CTA_LABEL: Record<string, string> = { SHOP_NOW: 'Shop now', ORDER_NOW: 'Order now', LEARN_MORE: 'Learn more', GET_OFFER: 'Get offer' };
export const STATE_LABEL: Record<AdState, string> = { live: 'Running', review: 'In review at Meta', rejected: 'Rejected by Meta', off: 'Switched off', ended: 'Ended' };

export const titleOf = (p: Pick<GrowthPost, 'caption' | 'kind'>) =>
  (p.caption ?? '').split('\n').map((x) => x.trim()).find(Boolean) ?? `A ${p.kind} without a caption`;

export const isWebLink = (v: string) => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(v.trim());

/** Better than (or equal to) usual, and nothing runs on it yet. */
export const worthRunning = (p: GrowthPost) => p.state === 'none' && !p.skipped && p.boostable !== false && (!p.best || p.best.times >= 1);
