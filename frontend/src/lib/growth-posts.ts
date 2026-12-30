import { apiFetch } from '@/lib/api';

/** Growth > Creatives library: the tenant's Instagram + Facebook posts, run as ads on both. */
export type PostMetric = 'saves' | 'shares' | 'reach' | 'comments' | 'likes';
export type AdState = 'live' | 'review' | 'rejected' | 'off' | 'ended';
export type RunMode = 'campaign' | 'adset' | 'existing';

export interface PostAd {
  id: string;
  platform: 'meta' | 'tiktok' | 'google';
  state: AdState;
  note: string | null;
  /** Not made from the post itself: the picture is the same. */
  byPicture: boolean;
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
  source: 'instagram' | 'facebook' | 'tiktok' | 'youtube' | 'drive';
  /** Google Drive file (never posted): picked by a person, or an item of the Content board. */
  file: { picked: boolean; contentId: number | null; approved: boolean } | null;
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
  /** The account it was posted from. */
  username: string | null;
  numbers: Record<PostMetric, number | null>;
  lift: Record<PostMetric, number | null>;
  /** `on` = the app it did best on. */
  best: { metric: PostMetric; times: number; on: GrowthPost['source'] } | null;
  boostable: boolean | null;
  skipped: boolean;
  state: AdState | 'none';
  ads: PostAd[];
  spend: number;
  roas: number | null;
  /** The same video on several apps: each app's own post, this one included. Empty = one app only. */
  copies: GrowthPost[];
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
  platform: 'meta' | 'tiktok' | 'google';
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
  } | null;
  /** Connected YouTube channels and the Google Ads account their ads run from. */
  youtube: {
    channels: number;
    accounts: Array<{ id: number; name: string }>;
    account: { id: number; name: string; currency: string | null; syncedAt: string | null; error: string | null } | null;
    campaigns: PostCampaign[];
  } | null;
  drive: { ready: boolean; connected: boolean };
  /** Ads being made in the background right now. */
  making: number[];
  /** Running ads of the last 30 days that show none of these posts. */
  otherAds: { count: number; spend: number };
  lists: CreativeLists;
  /** Inventory categories, to start an empty list. */
  fromStore: string[];
}

export interface PostOptions {
  /** Facebook Pages a new ad (from a Drive file) can come from. */
  pages: Array<{ id: string; name: string }>;
  pixels: Array<{ id: string; name: string }>;
  /** The one this account's running ads use; null = a person must pick. */
  pixelId: string | null;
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

export interface YoutubeOptions {
  logos: Array<{ id: string; url: string | null }>;
  shopLogo: string | null;
  /** Picked first: a logo this account's ads already use; null = a person must pick. */
  logo: string | null;
  businessName: string;
  /** Google counts orders on this account, so it can aim for them. */
  countsOrders: boolean;
  country: string | null;
  minDaily: number | null;
  warnings: string[];
}

export interface RunYoutubeInput {
  accountId: number;
  items: Array<{ postId: number; url: string; headline: string; description: string }>;
  mode: 'campaign' | 'existing';
  name?: string;
  goal?: 'sales' | 'traffic';
  budget?: number;
  adsetId?: string;
  businessName: string;
  /** A logo in the Google account, or 'shop'. */
  logo: string;
}

export interface RunProgress {
  result: 'pending' | 'ok' | 'failed';
  error: string | null;
  ads: Array<{ postId: number; adId: string }>;
  failed: Array<{ postId: number; error: string }>;
}

export interface RunPostsInput {
  accountId: number;
  items: Array<{ postId: number; url: string; text?: string; headline?: string }>;
  pageId?: string | null;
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
  /** Being made in the background (Drive files are sent to Meta first). */
  pending: boolean;
  campaignId: string | null;
  adsetId: string | null;
  ads: Array<{ postId: number; adId: string }>;
  failed: Array<{ postId: number; error: string }>;
  watching: boolean;
}

export const postsApi = {
  list: (accountId: number | null, tiktokId: number | null, googleId: number | null, signal?: AbortSignal) => apiFetch<PostsPage>('/growth/posts', { params: { ...(accountId ? { accountId } : {}), ...(tiktokId ? { tiktokId } : {}), ...(googleId ? { googleId } : {}) }, signal }),
  tiktokOptions: (accountId: number) => apiFetch<TikTokOptions>('/growth/posts/tiktok/options', { params: { accountId } }),
  runTikTok: (body: RunTikTokInput) => apiFetch<{ logId: number }>('/growth/posts/tiktok/run', { method: 'POST', body }),
  youtubeOptions: (accountId: number) => apiFetch<YoutubeOptions>('/growth/posts/youtube/options', { params: { accountId } }),
  runYoutube: (body: RunYoutubeInput) => apiFetch<{ logId: number }>('/growth/posts/youtube/run', { method: 'POST', body }),
  drivePick: () => apiFetch<{ step: 'pick' | 'connect'; url: string }>('/growth/posts/drive/pick'),
  removeFile: (id: number) => apiFetch<{ ok: true }>(`/growth/posts/${id}`, { method: 'DELETE' }),
  progress: (logId: number) => apiFetch<RunProgress>(`/growth/posts/run/${logId}`),
  options: (accountId: number) => apiFetch<PostOptions>('/growth/posts/options', { params: { accountId } }),
  sync: (accountId: number) => apiFetch<{ started: boolean }>('/growth/posts/sync', { method: 'POST', body: { accountId } }),
  run: (body: RunPostsInput) => apiFetch<RunPostsResult>('/growth/posts/run', { method: 'POST', body }),
  update: (id: number, body: { skip?: boolean; alone?: boolean; category?: string; type?: string }) => apiFetch<{ ok: true }>(`/growth/posts/${id}`, { method: 'PATCH', body }),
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

/** Every app's own post of one card. */
export const versions = (p: GrowthPost): GrowthPost[] => (p.copies.length ? p.copies : [p]);
/** The apps a card is on, Facebook copies of an Instagram post included. */
export const appsOf = (p: GrowthPost): Array<GrowthPost['source']> => Array.from(new Set(versions(p).flatMap((v): Array<GrowthPost['source']> => (v.alsoOnFacebook ? [v.source, 'facebook'] : [v.source]))));
/**
 * Which post of a card an ad on this platform is made from: the platform's own one keeps its likes,
 * otherwise a Facebook / Instagram or Drive one is sent. A post the platform refuses is the last choice.
 */
export function versionFor(p: GrowthPost, platform: PostAd['platform']): GrowthPost {
  const own: Array<GrowthPost['source']> = platform === 'tiktok' ? ['tiktok'] : platform === 'google' ? ['youtube'] : [];
  const order = [...own, 'instagram', 'facebook', 'drive'];
  const rank = (v: GrowthPost) => (order.includes(v.source) ? order.indexOf(v.source) : 9) + (v.boostable === false ? 20 : 0);
  return [...versions(p)].sort((a, b) => rank(a) - rank(b))[0];
}
/** Whether an ad on this platform can come from it at all (photos and licensed music are checked later). */
export const canGo = (p: GrowthPost, platform: PostAd['platform']) => {
  const v = versionFor(p, platform);
  return ['instagram', 'facebook', 'drive'].includes(v.source) || v.source === (platform === 'google' ? 'youtube' : platform);
};

export const TRACK_LABEL: Record<Track, string> = { live: 'Live', none: 'No ad yet', pending: 'Pending', error: 'Error', ended: 'Ended' };
export const APP_NAME = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube', drive: 'Google Drive' } as const;
export const PLATFORM_NAME = { meta: 'Meta', tiktok: 'TikTok', google: 'Google' } as const;
/** YouTube gives views where the others give reach. */
export const metricName = (p: Pick<GrowthPost, 'source'>, m: PostMetric) => (p.source === 'youtube' && m === 'reach' ? 'views' : m);
/** What a person picks for "no label". */
export const NO_LABEL = 'none';
export const isVideo = (p: Pick<GrowthPost, 'kind'>) => p.kind === 'reel' || p.kind === 'video';
/** Whole days since it was posted. */
export const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));

const EMOJI = new RegExp('[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\p{Regional_Indicator}\\u200d\\ufe0e\\ufe0f\\u20e3]', 'gu');
export const hasEmoji = (t: string) => t.replace(EMOJI, '') !== t;
/** "Rd." and "opp." don't end a sentence. */
const SHORT = /^\W*(rs|rd|st|opp|dr|mr|mrs|ms|vs|approx|incl)\.$/i;
const OPEN_END = new RegExp('[\\p{L}\\p{N}"\'”’)]$', 'u');
/**
 * A caption as ad text: no emoji, whole sentences only, as many as fit. Each line of a caption
 * counts as a sentence. Only a first sentence that is too long by itself is cut, at a comma or a word.
 */
export function tiktokText(caption: string | null, max = 100): string {
  const len = (t: string) => Array.from(t).length;
  const parts = (caption ?? '')
    .replace(EMOJI, '')
    // Not after "Rs. 1,999"; no lookbehind, older iPhones can't read it.
    .replace(/(\S*[.!?…۔؟])\s+(?=[^\d\s])/g, (all: string, word: string) => (SHORT.test(word) ? all : `${word}\n`))
    .split(/\n+/)
    .map((x) => x.replace(/\s+/g, ' ').trim())
    // Lines of hashtags are for the app, not for an ad.
    .filter((x) => x.replace(/#[^\s#]+/g, '').trim());
  let out = '';
  for (const p of parts) {
    const next = !out ? p : `${out}${OPEN_END.test(out) ? '. ' : ' '}${p}`;
    if (len(next) > max) break;
    out = next;
  }
  if (out || !parts.length) return out;
  const cut = Array.from(parts[0]).slice(0, max + 1).join('');
  const comma = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf(' - '), cut.lastIndexOf(': '));
  const at = comma > max * 0.5 ? comma : cut.lastIndexOf(' ');
  return (at > max * 0.3 ? cut.slice(0, at) : Array.from(parts[0]).slice(0, max).join('')).trim();
}

const flat = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[^a-z0-9]/g, '');
/** "Yummy Gummy" and yummygummynutrition.com are the same shop. */
export function sameBrand(name: string, hints: Array<string | null | undefined>): boolean {
  const n = flat(name);
  return n.length >= 4 && hints.some((h) => { const k = flat(h); return k.length >= 4 && (k.includes(n) || n.includes(k)); });
}
/** What to pick first in a list of brands' things: the only one, or the only one of this brand. Empty = the person picks. */
export function brandPick(rows: Array<{ id: string; name: string }>, hints: Array<string | null | undefined>): string {
  if (rows.length === 1) return rows[0].id;
  const mine = rows.filter((r) => sameBrand(r.name, hints));
  return mine.length === 1 ? mine[0].id : '';
}

const DAILY: Record<string, number> = { PKR: 2500, INR: 1000, AED: 40, SAR: 40, USD: 10, EUR: 10, GBP: 10, CAD: 15, AUD: 15 };
/** An example daily budget that makes sense in this currency. */
export function budgetHint(currency: string | null | undefined, min?: number | null): string | undefined {
  const usual = DAILY[(currency ?? '').toUpperCase()];
  const n = Math.max(usual ?? 0, min ? Math.ceil(min) * 2 : 0);
  return n ? `For example ${n}` : undefined;
}

/** What was typed in one platform's form, so the next one starts with it. Links are per post. */
export interface Typed {
  name?: string;
  links: Record<number, string>;
}

/** From 1 January 2027 TikTok takes no new ads in Sales ad groups made the old way. */
export const tiktokGroupClosed = (sales: boolean, groupId: string, o: TikTokOptions | null) => sales && Date.now() >= Date.UTC(2027, 0, 1) && !!o && !o.smartGroups.includes(groupId);

/** First line of a caption as a Google headline (twin of ytHeadline on the server). */
export function youtubeHeadline(caption: string | null): string {
  const line = (caption ?? '').split('\n').map((x) => x.replace(EMOJI, '').trim()).find(Boolean) ?? '';
  return tiktokText(line.replace(/!+/g, ''), 40);
}
