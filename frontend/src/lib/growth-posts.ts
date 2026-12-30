import { apiFetch } from '@/lib/api';

/** Growth > Creatives library: the tenant's Instagram + Facebook posts, run as ads on both. */
export type PostMetric = 'saves' | 'shares' | 'reach' | 'comments' | 'likes';
export type AdState = 'live' | 'review' | 'rejected' | 'off' | 'ended';
export type RunMode = 'campaign' | 'adset' | 'existing';

export interface PostAd {
  id: string;
  platform: 'meta' | 'tiktok';
  state: AdState;
  note: string | null;
  adset: string | null;
  campaign: string | null;
  spend: number;
  net: number;
  orders: number;
}

/** The tracker's five states (backend posts/library.ts trackOf). */
export type Track = 'none' | 'live' | 'pending' | 'error' | 'ended';
export interface LabelItem {
  id: string;
  name: string;
  words: string[];
}
export interface CreativeLists {
  categories: LabelItem[];
  types: LabelItem[];
}
export interface PostLabel {
  id: string | null;
  /** 'caption' = only suggested. */
  by: 'person' | 'caption' | null;
}
/** One of the three is set: a video file, the app's own player, or Meta's preview of the ad. */
export interface Playable {
  url: string | null;
  embed: string | null;
  preview: string | null;
}

export interface GrowthPost {
  id: number;
  source: 'instagram' | 'facebook' | 'tiktok';
  /** The same post is on the Facebook Page too (counted once). */
  alsoOnFacebook: boolean;
  /** An ad on it can show on Instagram. */
  instagram: boolean;
  track: Track;
  category: PostLabel;
  type: PostLabel;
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
  platform: 'meta' | 'tiktok';
  /** TikTok: a Sales campaign (website orders). */
  sales: boolean;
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
  /** The shop's own site, to start the link field. */
  defaultUrl?: string;
  bestSetId?: string | null;
  posts: GrowthPost[];
  campaigns: PostCampaign[];
  /** The TikTok ad account shown beside the Meta one; null = none connected. */
  tiktok: {
    accounts: Array<{ id: number; name: string }>;
    account: { id: number; name: string; currency: string | null; syncedAt: string | null; error: string | null };
    campaigns: PostCampaign[];
    /** Being made right now. */
    making: Array<{ logId: number; name: string | null; posts: number }>;
  } | null;
  lists: CreativeLists;
  /** Inventory categories, to start an empty list. */
  fromStore: string[];
}

export interface PostOptions {
  pixels: Array<{ id: string; name: string }>;
  riskyCities: Array<{ key: string; name: string; rate: number; lostMonthly: number }>;
  audiences: Array<{ id: string; name: string; lookalike: boolean }>;
  defaultUrl: string;
}

export interface TikTokOptions {
  pixels: Array<{ id: string; name: string }>;
  /** TikTok accounts an ad can run from. */
  identities: Array<{ id: string; name: string }>;
  /** Ad groups made the new way: the only Sales ones that take new ads from 2027. */
  smartGroups: string[];
  location: { id: string; name: string } | null;
  minDaily: number | null;
  warnings: string[];
}

export interface RunTikTokInput {
  accountId: number;
  items: Array<{ postId: number; url: string; text?: string }>;
  mode: 'campaign' | 'existing';
  name?: string;
  goal?: 'sales' | 'traffic';
  pixelId?: string | null;
  budget?: number;
  locationId?: string | null;
  adsetId?: string;
  identityId?: string | null;
}

export interface TikTokProgress {
  result: 'pending' | 'ok' | 'failed';
  error: string | null;
  ads: Array<{ postId: number; adId: string }>;
  failed: Array<{ postId: number; error: string }>;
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
  list: (accountId: number | null, tiktokId: number | null, signal?: AbortSignal) => apiFetch<PostsPage>('/growth/posts', { params: { ...(accountId ? { accountId } : {}), ...(tiktokId ? { tiktokId } : {}) }, signal }),
  tiktokOptions: (accountId: number) => apiFetch<TikTokOptions>('/growth/posts/tiktok/options', { params: { accountId } }),
  runTikTok: (body: RunTikTokInput) => apiFetch<{ logId: number }>('/growth/posts/tiktok/run', { method: 'POST', body }),
  tiktokProgress: (logId: number) => apiFetch<TikTokProgress>(`/growth/posts/tiktok/run/${logId}`),
  options: (accountId: number) => apiFetch<PostOptions>('/growth/posts/options', { params: { accountId } }),
  sync: (accountId: number) => apiFetch<{ started: boolean }>('/growth/posts/sync', { method: 'POST', body: { accountId } }),
  run: (body: RunPostsInput) => apiFetch<RunPostsResult>('/growth/posts/run', { method: 'POST', body }),
  update: (id: number, body: { skip?: boolean; category?: string; type?: string }) => apiFetch<{ ok: true }>(`/growth/posts/${id}`, { method: 'PATCH', body }),
  saveLists: (body: { categories: Array<{ id?: string; name: string; words: string[] }>; types: Array<{ id?: string; name: string; words: string[] }> }) => apiFetch<CreativeLists>('/growth/posts/lists', { method: 'PUT', body }),
  play: (id: number) => apiFetch<Playable>(`/growth/posts/${id}/play`),
  playAd: (adId: string) => apiFetch<Playable>(`/growth/ads/${encodeURIComponent(adId)}/play`),
  places: (accountId: number, adsetId: string) => apiFetch<{ facebook: boolean; instagram: boolean }>('/growth/posts/places', { params: { accountId, adsetId } }),
};

export const CTA_LABEL: Record<string, string> = { SHOP_NOW: 'Shop now', ORDER_NOW: 'Order now', LEARN_MORE: 'Learn more', GET_OFFER: 'Get offer' };
export const STATE_LABEL: Record<AdState, string> = { live: 'Running', review: 'In review', rejected: 'Rejected', off: 'Switched off', ended: 'Ended' };

export const titleOf = (p: Pick<GrowthPost, 'caption' | 'kind'>) =>
  (p.caption ?? '').split('\n').map((x) => x.trim()).find(Boolean) ?? `A ${p.kind} without a caption`;

export const isWebLink = (v: string) => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(v.trim());

export const TRACK_LABEL: Record<Track, string> = { live: 'Live', none: 'No ad yet', pending: 'Pending', error: 'Error', ended: 'Ended' };
export const APP_NAME = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' } as const;
/** What a person picks for "no label". */
export const NO_LABEL = 'none';
export const isVideo = (p: Pick<GrowthPost, 'kind'>) => p.kind === 'reel' || p.kind === 'video';
/** Whole days since it was posted. */
export const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));

const EMOJI = new RegExp('[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\p{Regional_Indicator}\\u200d\\ufe0e\\ufe0f\\u20e3]', 'gu');
export const hasEmoji = (t: string) => t.replace(EMOJI, '') !== t;
/** A caption as TikTok ad text: no emoji, at most 100 characters, cut between words (twin of ttText on the server). */
export function tiktokText(caption: string | null, max = 100): string {
  const t = (caption ?? '').replace(EMOJI, '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(t);
  if (chars.length <= max) return t;
  const cut = chars.slice(0, max).join('');
  const at = cut.lastIndexOf(' ');
  return (at > max * 0.5 ? cut.slice(0, at) : cut).trim();
}

/** From 1 January 2027 TikTok takes no new ads in Sales ad groups made the old way. */
export const tiktokGroupClosed = (sales: boolean, groupId: string, o: TikTokOptions | null) => sales && Date.now() >= Date.UTC(2027, 0, 1) && !!o && !o.smartGroups.includes(groupId);
