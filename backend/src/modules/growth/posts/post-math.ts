/**
 * Growth > Posts: pure rules for "does this post do better than usual" and
 * "what is its ad doing". No I/O; unit-tested in post-ads.spec.ts.
 */
export type PostMetric = 'saves' | 'shares' | 'reach' | 'comments' | 'likes';
/** Order = tie-break: a save or share says more about an ad than a like. */
export const POST_METRICS: PostMetric[] = ['saves', 'shares', 'reach', 'comments', 'likes'];
export type PostNumbers = Record<PostMetric, number | null>;
export type AdState = 'live' | 'review' | 'rejected' | 'off' | 'ended';

/** Fewer posts than this and "usual" means nothing. */
export const MIN_POSTS_FOR_USUAL = 5;
const USUAL_OVER = 30;
/** Below this count a multiple is noise (3 saves against a usual of 1). */
const MIN_COUNT = 5;

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The middle value of the last 30 posts per metric; null = not enough data. */
export function usualOf(posts: Array<PostNumbers & { postedAt: Date }>): PostNumbers {
  const last = [...posts].sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime()).slice(0, USUAL_OVER);
  const out = {} as PostNumbers;
  for (const m of POST_METRICS) {
    const v = last.map((p) => p[m]).filter((x): x is number => x != null);
    out[m] = v.length >= MIN_POSTS_FOR_USUAL ? median(v) : null;
  }
  return out;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/** How many times the usual, per metric; null where it can't be said. */
export function liftOf(p: PostNumbers, usual: PostNumbers): PostNumbers {
  const out = {} as PostNumbers;
  for (const m of POST_METRICS) {
    const v = p[m];
    const u = usual[m];
    out[m] = v == null || u == null || u <= 0 ? null : r1(v / u);
  }
  return out;
}

/** The metric this post is strongest on. */
export function bestLift(p: PostNumbers, lift: PostNumbers): { metric: PostMetric; times: number } | null {
  let best: { metric: PostMetric; times: number } | null = null;
  for (const m of POST_METRICS) {
    const t = lift[m];
    if (t == null || (p[m] ?? 0) < MIN_COUNT) continue;
    if (!best || t > best.times) best = { metric: m, times: t };
  }
  return best;
}

/** What one ad is doing, from Meta's effective status. */
export function adStateOf(status: string | null | undefined, ended: boolean): AdState {
  const s = (status ?? '').toUpperCase();
  if (s === 'DISAPPROVED' || s === 'WITH_ISSUES') return 'rejected';
  if (ended) return 'ended';
  if (s === 'ACTIVE') return 'live';
  if (s === 'PENDING_REVIEW' || s === 'IN_PROCESS' || s === 'PREAPPROVED') return 'review';
  return 'off';
}

const RANK: AdState[] = ['live', 'review', 'rejected', 'off', 'ended'];
/** One state for a post that several ads use. */
export function postState(ads: AdState[]): AdState | 'none' {
  return RANK.find((s) => ads.includes(s)) ?? 'none';
}

/** Which of the tenant's posts an ad shows: the post it was made from, else the one Meta shows, else by link, else the Facebook post. */
export function matchPost(
  cr: { source?: string | null; effective?: string | null; permalink?: string | null; story?: string | null },
  ids: Set<string>,
  byLink: Map<string, string>,
): string | null {
  if (cr.source && ids.has(cr.source)) return cr.source;
  if (cr.effective && ids.has(cr.effective)) return cr.effective;
  const code = shortcode(cr.permalink);
  return (code && byLink.get(code)) || (cr.story && ids.has(cr.story) ? cr.story : null);
}

/** instagram.com/p/<code>/ and /reel/<code>/ are the same post. */
export function shortcode(url: string | null | undefined): string | null {
  return /instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/i.exec(url ?? '')?.[1] ?? null;
}

export function kindOf(mediaType: string | null | undefined, productType: string | null | undefined): 'reel' | 'video' | 'photo' | 'carousel' {
  if (productType === 'REELS') return 'reel';
  if (mediaType === 'CAROUSEL_ALBUM') return 'carousel';
  return mediaType === 'VIDEO' ? 'video' : 'photo';
}

/** Ad sets we can add a website ad to (WhatsApp, Messenger, app… need another button). */
export function isWebsiteSet(destinationType: string | null | undefined): boolean {
  const d = (destinationType ?? '').toUpperCase();
  return d === '' || d === 'UNDEFINED' || d === 'WEBSITE';
}
