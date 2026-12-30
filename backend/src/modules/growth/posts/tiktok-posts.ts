import type { TikTokCreateDraft } from '../platforms/ad-writer.types';
import type { AdState } from './post-math';
import { isHttpUrl, MAX_POSTS, RunItem } from './post-run';

/**
 * Growth > Creatives library, TikTok side. Pure; unit-tested in tiktok-posts.spec.ts.
 * Two ways to run a post: a TikTok post runs as ITSELF (Spark Ads, "pull"); a
 * Facebook / Instagram video is SENT to TikTok and runs as an ad from the shop's
 * TikTok account without showing on its profile ("push", ads-only).
 */
export interface TikTokRunItem extends RunItem {
  /** Only for sent videos: TikTok shows it on the ad. */
  text?: string;
}
export interface TikTokRunInput {
  accountId: number;
  items: TikTokRunItem[];
  mode: 'campaign' | 'existing';
  /** mode 'campaign' */
  name?: string;
  goal?: 'sales' | 'traffic';
  pixelId?: string | null;
  budget?: number | null;
  locationId?: string | null;
  /** mode 'existing' */
  adsetId?: string;
  /** The TikTok account sent videos run from. */
  identityId?: string | null;
}

export const TT_TEXT_MAX = 100;
/** From this day TikTok refuses new Sales ads in campaigns made the old way. */
export const LEGACY_SALES_END = Date.UTC(2027, 0, 1);

/** TikTok gives no post date, but the post id starts with it (seconds, upper 32 bits). */
export function ttPostTime(itemId: string, now = Date.now()): Date | null {
  if (!/^\d{15,20}$/.test(itemId)) return null;
  const ms = Number(BigInt(itemId) >> BigInt(32)) * 1000;
  return ms > Date.UTC(2016, 0, 1) && ms < now + 86_400_000 ? new Date(ms) : null;
}

/** What a TikTok ad is really doing: its own switch AND the ad group, campaign and review above it. */
export function ttAdState(secondary: string | null | undefined, operation: string | null | undefined): AdState {
  const s = (secondary ?? '').toUpperCase();
  if (/AUDIT_DENY|QUALIFICATION_DENY|OFFLINE_AUDIT/.test(s)) return 'rejected';
  // Switched off by a person beats "under review".
  if ((operation ?? '').toUpperCase() === 'DISABLE' || /_DISABLE$/.test(s)) return 'off';
  if (/AUDIT_DELIVERY_OK|DELIVERY_OK|DELIVERY_AND|PARTIALLY_APPROVED|_EXCEED$/.test(s)) return 'live';
  if (/AUDIT|PRE_ONLINE|PROCESS_AUDIO|NOT_START/.test(s)) return 'review';
  if (s === 'AD_STATUS_DONE') return 'ended';
  return 'off';
}

/** TikTok refuses emoji in names and texts. */
export function noEmoji(s: string): string {
  return s
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0e\ufe0f\u20e3]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A caption as TikTok ad text: no emoji, at most 100 characters, cut between words. */
export function ttText(caption: string | null | undefined, max = TT_TEXT_MAX): string {
  const t = noEmoji(caption ?? '');
  const chars = [...t];
  if (chars.length <= max) return t;
  const cut = chars.slice(0, max).join('');
  const at = cut.lastIndexOf(' ');
  return (at > max * 0.5 ? cut.slice(0, at) : cut).trim();
}

/** Campaigns whose ads send people to a website (not app, shop, lead or live campaigns). */
export const isTikTokSales = (objective: string | null | undefined) => /\bWEB_CONVERSIONS\b/i.test(objective ?? '');
export const isTikTokWeb = (objective: string | null | undefined) => isTikTokSales(objective) || /^TRAFFIC\b/i.test(objective ?? '');

const MIN_DAILY: Record<string, number> = { PKR: 1000 };
export const minDaily = (currency: string | null | undefined) => MIN_DAILY[(currency ?? '').toUpperCase()] ?? null;

export function tiktokRunProblems(d: TikTokRunInput, currency?: string | null): string[] {
  const e: string[] = [];
  if (!d.items?.length) e.push('Pick a post.');
  if ((d.items?.length ?? 0) > MAX_POSTS) e.push(`At most ${MAX_POSTS} posts at once.`);
  if (new Set(d.items?.map((i) => i.postId)).size !== (d.items?.length ?? 0)) e.push('The same post is picked twice.');
  if (d.items?.some((i) => !isHttpUrl(i.url))) e.push('Every post needs a website link starting with https://.');
  if (d.items?.some((i) => [...(i.text ?? '')].length > TT_TEXT_MAX)) e.push(`TikTok ad text can be at most ${TT_TEXT_MAX} characters.`);
  if (d.items?.some((i) => i.text && noEmoji(i.text) !== i.text.replace(/\s+/g, ' ').trim())) e.push('TikTok does not allow emoji in the ad text.');
  if (d.mode === 'campaign') {
    if (!d.name?.trim()) e.push('Name the campaign.');
    if (d.goal !== 'sales' && d.goal !== 'traffic') e.push('Pick what you want from the campaign.');
    if (d.goal === 'sales' && !d.pixelId) e.push('Pick the TikTok pixel that counts orders.');
    if (!d.locationId) e.push('TikTok did not give your country. Try again in a minute.');
    const min = minDaily(currency);
    if (!(Number(d.budget) > 0)) e.push('Enter a daily budget.');
    else if (min && Number(d.budget) < min) e.push(`TikTok needs a daily budget of at least ${min} ${(currency ?? '').toUpperCase()}.`);
  } else if (d.mode === 'existing') {
    if (!d.adsetId) e.push('Pick an ad group.');
  } else e.push('Pick where it should run.');
  return e;
}

/** The existing TikTok campaign / ad group bodies take a builder draft. */
export function draftOf(d: TikTokRunInput): TikTokCreateDraft {
  return {
    platform: 'tiktok',
    objective: d.goal === 'traffic' ? 'TRAFFIC' : 'WEB_CONVERSIONS',
    name: noEmoji(d.name ?? ''),
    cbo: false,
    budgetType: 'daily',
    budget: Number(d.budget),
    bidStrategy: 'LOWEST_COST_WITHOUT_CAP',
    pixelId: d.pixelId ?? null,
    conversionEvent: 'SHOPPING',
    locationIds: [String(d.locationId)],
    ageGroups: [],
    gender: 'GENDER_UNLIMITED',
    videoId: '',
    adText: '',
    cta: 'SHOP_NOW',
    url: d.items[0]?.url ?? '',
  };
}

export interface TikTokIdentity {
  id: string;
  type: string;
  bcId: string | null;
}
export interface TikTokAdPlan {
  name: string;
  url: string;
  identity: TikTokIdentity;
  /** The post itself… */
  itemId?: string;
  /** …or a video sent to TikTok, with its cover and text. */
  video?: { id: string; coverId: string; text: string };
}

const who = (i: TikTokIdentity) => ({
  identity_type: i.type,
  identity_id: i.id,
  ...(i.type === 'BC_AUTH_TT' ? { identity_authorized_bc_id: i.bcId } : {}),
});

/** One ad, switched off, for /smart_plus/ad/create/. `url` already carries its tags. */
export function smartAdBody(adv: string, adgroupId: string, a: TikTokAdPlan, ctaId: string): Record<string, unknown> {
  return {
    advertiser_id: adv,
    adgroup_id: adgroupId,
    ad_name: a.name,
    operation_status: 'DISABLE',
    creative_list: [
      {
        creative_info: {
          ad_format: 'SINGLE_VIDEO',
          ...who(a.identity),
          ...(a.itemId ? { tiktok_item_id: a.itemId } : { video_info: { video_id: a.video!.id }, image_info: [{ web_uri: a.video!.coverId }] }),
        },
      },
    ],
    ...(a.itemId ? {} : { ad_text_list: [{ ad_text: a.video!.text }] }),
    landing_page_url_list: [{ landing_page_url: a.url }],
    // Ads-only: a sent video never appears on the shop's public profile.
    ad_configuration: { call_to_action_id: ctaId, ...(a.itemId ? {} : { dark_post_status: 'ON' }) },
  };
}

/** One ad, switched off, for the classic /ad/create/ (Traffic, and ad groups made the old way). */
export function classicAdBody(adv: string, adgroupId: string, a: TikTokAdPlan, ctaId: string | null): Record<string, unknown> {
  return {
    advertiser_id: adv,
    adgroup_id: adgroupId,
    creatives: [
      {
        ad_name: a.name,
        operation_status: 'DISABLE',
        ad_format: 'SINGLE_VIDEO',
        ...who(a.identity),
        ...(a.itemId ? { tiktok_item_id: a.itemId } : { video_id: a.video!.id, image_ids: [a.video!.coverId], ad_text: a.video!.text, dark_post_status: 'ON' }),
        ...(ctaId ? { call_to_action_id: ctaId } : { call_to_action: 'SHOP_NOW' }),
        landing_page_url: a.url,
      },
    ],
  };
}

/** `growth_posts.sent_videos`: ad account id → the video's id on TikTok (sent once, used again). */
export function sentVideos(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string' && !!e[1]));
}
