import type { AdState } from './post-math';
import { isHttpUrl, MAX_POSTS, RunItem } from './post-run';
import { noEmoji, ttText } from './tiktok-posts';

/**
 * Growth > Creatives library, YouTube side (Google Ads "Demand Gen" video ads).
 * Pure; unit-tested in youtube-posts.spec.ts. A YouTube video runs as itself; a
 * Facebook / Instagram video is SENT to a channel Google keeps for the ad account
 * (unlisted), so it never appears on the shop's own channel.
 */
export interface YoutubeRunItem extends RunItem {
  headline: string;
  description: string;
}
export interface YoutubeRunInput {
  accountId: number;
  items: YoutubeRunItem[];
  mode: 'campaign' | 'existing';
  /** mode 'campaign' */
  name?: string;
  goal?: 'sales' | 'traffic';
  budget?: number | null;
  /** mode 'existing' */
  adsetId?: string;
  businessName: string;
  /** A square image already in the Google account, or 'shop' = the workspace logo. */
  logo: string;
}

export const HEAD_MAX = 40;
export const TEXT_MAX = 90;
export const BUSINESS_MAX = 25;
export const SHOP_LOGO = 'shop';
/** `growth_posts.sent_videos` key: one upload serves every Google ad account. */
export const YT_KEY = 'yt';
export const LOGO_RE = /^customers\/\d{1,20}\/assets\/\d{1,20}$/;

/** Google refuses "!" in headlines and emoji anywhere. */
export const ytHeadline = (caption: string | null | undefined) => ttText((caption ?? '').split('\n').map((x) => noEmoji(x)).find(Boolean)?.replace(/!+/g, ''), HEAD_MAX);
export const ytDescription = (caption: string | null | undefined) => ttText(caption, TEXT_MAX);

export function youtubeRunProblems(d: YoutubeRunInput, min?: number | null, currency?: string | null): string[] {
  const e: string[] = [];
  const len = (s: string | undefined) => [...(s ?? '').trim()].length;
  if (!d.items?.length) e.push('Pick a post.');
  if ((d.items?.length ?? 0) > MAX_POSTS) e.push(`At most ${MAX_POSTS} posts at once.`);
  if (new Set(d.items?.map((i) => i.postId)).size !== (d.items?.length ?? 0)) e.push('The same post is picked twice.');
  if (d.items?.some((i) => !isHttpUrl(i.url))) e.push('Every post needs a website link starting with https://.');
  if (d.items?.some((i) => !len(i.headline))) e.push('Write a headline.');
  if (d.items?.some((i) => len(i.headline) > HEAD_MAX)) e.push(`A headline can be at most ${HEAD_MAX} characters.`);
  if (d.items?.some((i) => /!/.test(i.headline ?? ''))) e.push('Google does not allow ! in a headline.');
  if (d.items?.some((i) => !len(i.description))) e.push('Write a description.');
  if (d.items?.some((i) => len(i.description) > TEXT_MAX)) e.push(`A description can be at most ${TEXT_MAX} characters.`);
  if (d.items?.some((i) => [i.headline, i.description].some((t) => t && noEmoji(t) !== t.replace(/\s+/g, ' ').trim()))) e.push('Google does not allow emoji in ad texts.');
  if (!len(d.businessName)) e.push('Add the business name.');
  if (len(d.businessName) > BUSINESS_MAX) e.push(`The business name can be at most ${BUSINESS_MAX} characters.`);
  if (d.logo !== SHOP_LOGO && !LOGO_RE.test(d.logo ?? '')) e.push('Pick a square logo.');
  if (d.mode === 'campaign') {
    if (!d.name?.trim()) e.push('Name the campaign.');
    if (d.goal !== 'sales' && d.goal !== 'traffic') e.push('Pick what you want from the campaign.');
    if (!(Number(d.budget) > 0)) e.push('Enter a daily budget.');
    else if (min && Number(d.budget) < min) e.push(`Google needs a daily budget of at least ${Math.ceil(min).toLocaleString('en-US')} ${(currency ?? '').toUpperCase()}`.trim() + '.');
  } else if (d.mode === 'existing') {
    if (!d.adsetId) e.push('Pick an ad group.');
  } else e.push('Pick where it should run.');
  return e;
}

/** What a Google ad is really doing: its own switch, the ad group and campaign above it, and Google's review. */
export function gAdState(a: { ad?: string | null; group?: string | null; campaign?: string | null; approval?: string | null; review?: string | null; ended?: boolean }): AdState {
  if (a.approval === 'DISAPPROVED') return 'rejected';
  if (a.ended) return 'ended';
  if (a.ad !== 'ENABLED' || a.group !== 'ENABLED' || a.campaign !== 'ENABLED') return 'off';
  if (a.review === 'REVIEW_IN_PROGRESS' || a.review === 'UNDER_APPEAL' || !a.approval || a.approval === 'UNKNOWN' || a.approval === 'UNSPECIFIED') return 'review';
  return 'live';
}

const R = (cid: string, kind: string, n: number) => `customers/${cid}/${kind}/-${n}`;

/** Budget + campaign + ad group (with country and language), all PAUSED, in one request. */
export function demandGenOps(cid: string, d: { name: string; budgetMicros: string; goal: 'sales' | 'traffic'; geoId: string; languageIds: string[]; stamp: number }): unknown[] {
  const [budget, campaign, group] = [R(cid, 'campaignBudgets', 1), R(cid, 'campaigns', 2), R(cid, 'adGroups', 3)];
  const name = noEmoji(d.name).slice(0, 200);
  return [
    { campaignBudgetOperation: { create: { resourceName: budget, name: `${name} budget ${d.stamp}`, amountMicros: d.budgetMicros, deliveryMethod: 'STANDARD', explicitlyShared: false } } },
    {
      campaignOperation: {
        create: {
          resourceName: campaign, name, status: 'PAUSED', advertisingChannelType: 'DEMAND_GEN', campaignBudget: budget,
          ...(d.goal === 'traffic' ? { targetSpend: {} } : { maximizeConversions: {} }),
          containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING',
        },
      },
    },
    { adGroupOperation: { create: { resourceName: group, campaign, name: `${name}, ad group`, status: 'PAUSED' } } },
    // Demand Gen takes places and languages on the ad group, not on the campaign.
    { adGroupCriterionOperation: { create: { adGroup: group, location: { geoTargetConstant: `geoTargetConstants/${d.geoId}` } } } },
    ...d.languageIds.map((l) => ({ adGroupCriterionOperation: { create: { adGroup: group, language: { languageConstant: `languageConstants/${l}` } } } })),
  ];
}

/** Google refuses a second campaign with the same name: "Winter sale", then "Winter sale (2)". */
export function freeName(name: string, taken: string[]): string {
  const used = new Set(taken.map((t) => t.trim().toLowerCase()));
  const base = noEmoji(name).slice(0, 200);
  if (!used.has(base.toLowerCase())) return base;
  let n = 2;
  while (used.has(`${base} (${n})`.toLowerCase())) n++;
  return `${base} (${n})`;
}

/** One video ad, PAUSED. */
export function videoAdOp(adGroup: string, a: { name: string; url: string; headline: string; description: string; businessName: string; videoAsset: string; logoAsset: string }): unknown {
  return {
    adGroupAdOperation: {
      create: {
        adGroup,
        status: 'PAUSED',
        ad: {
          name: a.name,
          finalUrls: [a.url],
          demandGenVideoResponsiveAd: {
            headlines: [{ text: a.headline }],
            longHeadlines: [{ text: a.headline }],
            descriptions: [{ text: a.description }],
            businessName: { text: a.businessName },
            videos: [{ asset: a.videoAsset }],
            logoImages: [{ asset: a.logoAsset }],
          },
        },
      },
    },
  };
}

/** YouTube refuses < and > in titles. */
export const videoTitle = (s: string) => noEmoji(s).replace(/[<>]/g, '').slice(0, 95).trim() || 'Video';
