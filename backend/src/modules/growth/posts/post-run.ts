import { toMinor } from '../platforms/ad-writer.types';

/**
 * Growth > Creatives: run EXISTING Instagram or Facebook posts as ads. Pure: checks the request
 * and builds the exact Meta request bodies. Everything is created PAUSED.
 */
export type RunMode = 'campaign' | 'adset' | 'existing';
export interface RunItem {
  postId: number;
  url: string;
}
/** A Drive file has no post behind it: its ad needs words of its own. */
export interface MetaRunItem extends RunItem {
  text?: string;
  headline?: string;
}
export interface RunInput {
  accountId: number;
  items: MetaRunItem[];
  /** The Facebook Page new ads (from Drive files) come from. */
  pageId?: string | null;
  mode: RunMode;
  /** mode 'campaign' */
  name?: string;
  goal?: 'sales' | 'traffic';
  pixelId?: string | null;
  /** mode 'adset' */
  campaignId?: string;
  /** mode 'existing' */
  adsetId?: string;
  /** Daily budget, major units. Not used when the campaign holds the budget. */
  budget?: number | null;
  audienceId?: string | null;
  audienceName?: string | null;
  excludeAudienceId?: string | null;
  excludeCities?: Array<{ key: string; name: string }>;
  cta: string;
  watch?: boolean;
}

/** Ads run on Instagram AND Facebook together, from the one post. */
export const POST_PLATFORMS = ['facebook', 'instagram'];
export const POST_CTAS = ['SHOP_NOW', 'ORDER_NOW', 'LEARN_MORE', 'GET_OFFER'] as const;
export const URL_TAGS =
  'utm_source=meta&utm_medium=paid&utm_campaign={{campaign.id}}&utm_term={{adset.id}}&utm_content={{ad.id}}&utm_id={{campaign.id}}';
export const MAX_POSTS = 10;

export function runProblems(d: RunInput): string[] {
  const e: string[] = [];
  if (!d.items?.length) e.push('Pick a post.');
  if ((d.items?.length ?? 0) > MAX_POSTS) e.push(`At most ${MAX_POSTS} posts at once.`);
  if (new Set(d.items?.map((i) => i.postId)).size !== (d.items?.length ?? 0)) e.push('The same post is picked twice.');
  if (d.items?.some((i) => !isHttpUrl(i.url))) e.push('Every post needs a website link starting with https://.');
  if (!(POST_CTAS as readonly string[]).includes(d.cta)) e.push('Pick a button.');
  if (d.mode === 'campaign') {
    if (!d.name?.trim()) e.push('Name the campaign.');
    if (d.goal !== 'sales' && d.goal !== 'traffic') e.push('Pick what you want from the campaign.');
    if (d.goal === 'sales' && !d.pixelId) e.push('Pick the pixel that counts orders.');
    if (!(Number(d.budget) > 0)) e.push('Enter a daily budget.');
  } else if (d.mode === 'adset') {
    if (!d.campaignId) e.push('Pick a campaign.');
  } else if (d.mode === 'existing') {
    if (!d.adsetId) e.push('Pick an ad set.');
  } else e.push('Pick where it should run.');
  if (d.audienceId && d.audienceId === d.excludeAudienceId) e.push('The same audience can’t be both shown to and left out.');
  return e;
}

export function isHttpUrl(v: string | null | undefined): boolean {
  try {
    const u = new URL(String(v ?? '').trim());
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.');
  } catch {
    return false;
  }
}

export function targetingBody(d: RunInput, geo: Record<string, unknown>): Record<string, unknown> {
  const cities = d.excludeCities?.filter((c) => c.key) ?? [];
  return {
    geo_locations: geo,
    ...(cities.length ? { excluded_geo_locations: { cities: cities.map((c) => ({ key: c.key })) } } : {}),
    age_min: 18,
    age_max: 65,
    ...(d.audienceId ? { custom_audiences: [{ id: d.audienceId }] } : {}),
    ...(d.excludeAudienceId ? { excluded_custom_audiences: [{ id: d.excludeAudienceId }] } : {}),
    publisher_platforms: POST_PLATFORMS,
    // A chosen audience is used as it is; otherwise Meta finds the people.
    targeting_automation: { advantage_audience: d.audienceId ? 0 : 1 },
  };
}

export function campaignBody(d: RunInput, currency: string | null): Record<string, unknown> {
  return {
    name: d.name!.trim().slice(0, 400),
    objective: d.goal === 'traffic' ? 'OUTCOME_TRAFFIC' : 'OUTCOME_SALES',
    status: 'PAUSED',
    special_ad_categories: [],
    buying_type: 'AUCTION',
    daily_budget: toMinor(Number(d.budget), currency),
    bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
  };
}

export const audienceLabel = (d: RunInput) => (d.audienceId ? d.audienceName?.trim() || 'Saved audience' : 'New people');

/** The first ad set of a new campaign (the campaign holds the budget). */
export function firstAdsetBody(d: RunInput, campaignId: string, countryIso: string): Record<string, unknown> {
  const sales = d.goal !== 'traffic';
  return {
    name: audienceLabel(d).slice(0, 400),
    campaign_id: campaignId,
    status: 'PAUSED',
    billing_event: 'IMPRESSIONS',
    optimization_goal: sales ? 'OFFSITE_CONVERSIONS' : 'LINK_CLICKS',
    destination_type: 'WEBSITE',
    ...(sales
      ? {
          promoted_object: { pixel_id: d.pixelId, custom_event_type: 'PURCHASE' },
          attribution_spec: [
            { event_type: 'CLICK_THROUGH', window_days: 7 },
            { event_type: 'VIEW_THROUGH', window_days: 1 },
          ],
        }
      : {}),
    targeting: targetingBody(d, { countries: [countryIso] }),
  };
}

/** What Meta returns for an ad set that already runs in the campaign. */
export interface SiblingAdset {
  optimization_goal?: string;
  billing_event?: string;
  destination_type?: string;
  promoted_object?: Record<string, unknown>;
  attribution_spec?: unknown;
  bid_amount?: number | string;
  bid_constraints?: unknown;
  end_time?: string;
  targeting?: { geo_locations?: Record<string, unknown> };
}
const PROMOTED = ['pixel_id', 'custom_event_type', 'custom_event_str', 'custom_conversion_id', 'pixel_rule', 'page_id'];

/**
 * A new ad set in a running campaign: same goal, pixel and places as an ad set
 * already there, another audience. `sharedBudget` = the campaign holds the
 * budget (then its bid limit is copied too); otherwise the ad set gets its own.
 */
export function siblingAdsetBody(
  d: RunInput,
  campaignId: string,
  sib: SiblingAdset,
  sharedBudget: { lifetime: boolean } | null,
  currency: string | null,
  countryIso: string,
): Record<string, unknown> {
  const promoted = Object.fromEntries(Object.entries(sib.promoted_object ?? {}).filter(([k]) => PROMOTED.includes(k)));
  return {
    name: audienceLabel(d).slice(0, 400),
    campaign_id: campaignId,
    status: 'PAUSED',
    billing_event: sib.billing_event ?? 'IMPRESSIONS',
    optimization_goal: sib.optimization_goal ?? 'LINK_CLICKS',
    ...(sib.destination_type && sib.destination_type !== 'UNDEFINED' ? { destination_type: sib.destination_type } : {}),
    ...(Object.keys(promoted).length ? { promoted_object: promoted } : {}),
    ...(sib.attribution_spec ? { attribution_spec: sib.attribution_spec } : {}),
    ...(sharedBudget
      ? {
          ...(sib.bid_amount != null ? { bid_amount: Number(sib.bid_amount) } : {}),
          ...(sib.bid_constraints ? { bid_constraints: sib.bid_constraints } : {}),
          ...(sharedBudget.lifetime && sib.end_time ? { end_time: sib.end_time } : {}),
        }
      : { daily_budget: toMinor(Number(d.budget), currency), bid_strategy: 'LOWEST_COST_WITHOUT_CAP' }),
    targeting: targetingBody(d, sib.targeting?.geo_locations ?? { countries: [countryIso] }),
  };
}

export interface RunPost {
  id: number;
  /** Default 'instagram'. */
  source?: string;
  mediaId: string;
  pageId: string;
  igUserId: string;
  caption: string | null;
  url: string;
  /** Set = a new ad from this file, not from a post. */
  file?: { load: () => Promise<{ buffer: Buffer; mime: string; name: string }>; text: string; headline: string };
}

/** The Growth rule behind "Tell me if it loses money" (it suggests a pause, never pauses). */
export const watchSpec = (adIds: string[]) => ({
  periodDays: 3,
  metrics: ['spend', 'roas'],
  by: ['ad'],
  filters: [{ dim: 'ad', values: adIds }],
  having: [
    { metric: 'spend', op: '>', value: 0 },
    { metric: 'roas', op: '<', value: 1.5 },
  ],
  model: 'last',
  win: 7,
  action: { type: 'pause' },
});

/** The ad's name: first line of the caption. */
export function adName(p: Pick<RunPost, 'caption' | 'mediaId' | 'source'>): string {
  const line = (p.caption ?? '').split('\n').map((x) => x.trim()).find(Boolean);
  return (line ? [...line].slice(0, 80).join('') : `${p.source === 'drive' ? 'File' : p.source === 'facebook' ? 'Facebook post' : 'Instagram post'} ${p.mediaId}`).trim();
}

/** The post itself is the ad: no new picture, text or video is uploaded. */
export function creativeBody(p: RunPost, cta: string): Record<string, unknown> {
  return {
    name: `${adName(p)} (post)`,
    ...(p.source === 'facebook'
      ? { object_story_id: p.mediaId, ...(p.igUserId ? { instagram_user_id: p.igUserId } : {}) }
      : { object_id: p.pageId, instagram_user_id: p.igUserId, source_instagram_media_id: p.mediaId }),
    call_to_action: { type: cta, value: { link: p.url.trim() } },
    url_tags: URL_TAGS,
  };
}
