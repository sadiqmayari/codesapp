import type { AdState } from './post-math';

/**
 * Growth > Creatives library: pure rules for the tenant's own labels (category,
 * product type), the tracker status of a post and Facebook copies of Instagram
 * posts. No I/O; unit-tested in library.spec.ts.
 */
export interface LabelItem {
  id: string;
  name: string;
  /** Extra words that mean this label when they are in the caption. */
  words: string[];
}
export interface CreativeLists {
  categories: LabelItem[];
  types: LabelItem[];
}
/** What a person picks to say "no label", so the caption stops suggesting one. */
export const NO_LABEL = 'none';
export const MAX_LABELS = 30;
const ID = /^[a-z0-9-]{1,24}$/;

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function items(raw: unknown): LabelItem[] {
  if (!Array.isArray(raw)) return [];
  const out: LabelItem[] = [];
  const names = new Set<string>();
  const ids = new Set<string>([NO_LABEL]);
  for (const r of raw as Array<Record<string, unknown>>) {
    const name = clean(r?.name, 60);
    if (!name || names.has(name.toLowerCase())) continue;
    let id = typeof r.id === 'string' && ID.test(r.id) && !ids.has(r.id) ? r.id : '';
    for (let n = out.length + 1; !id; n++) {
      const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 18) || 'label';
      const c = ids.has(base) ? `${base}-${n}` : base;
      if (!ids.has(c)) id = c;
    }
    const words = (Array.isArray(r.words) ? r.words : []).map((w) => clean(w, 40)).filter(Boolean).slice(0, 20);
    names.add(name.toLowerCase());
    ids.add(id);
    out.push({ id, name, words: [...new Set(words)] });
    if (out.length >= MAX_LABELS) break;
  }
  return out;
}

/** The ONE reader of `companies.creative_lists`; also cleans what the browser sends. */
export function resolveLists(raw: unknown): CreativeLists {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { categories: items(r.categories), types: items(r.types) };
}

/** Lower-case words, plural s dropped: "Protein Bars!" → ["protein", "bar"]. */
const tokens = (s: string) => (s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w));

/** The label whose name or words are in the caption (hashtags too); the most specific one wins. */
export function suggestLabel(caption: string | null | undefined, list: LabelItem[]): string | null {
  const said = new Set(tokens(caption ?? ''));
  if (!said.size) return null;
  const has = (phrase: string) => {
    const t = tokens(phrase);
    return t.length > 0 && (t.every((w) => said.has(w)) || said.has(t.join(''))) ? t.length : 0;
  };
  let best: { id: string; score: number } | null = null;
  for (const it of list) {
    // The name itself beats a helper word of the same length.
    const score = Math.max(has(it.name) * 2 + (has(it.name) ? 1 : 0), ...it.words.map((w) => has(w) * 2));
    if (score > 0 && (!best || score > best.score)) best = { id: it.id, score };
  }
  return best?.id ?? null;
}

export interface Label {
  id: string | null;
  /** 'person' = picked by someone, 'caption' = only a suggestion. */
  by: 'person' | 'caption' | null;
}

export function labelOf(stored: string | null, caption: string | null, list: LabelItem[]): Label {
  if (stored === NO_LABEL) return { id: null, by: 'person' };
  if (stored && list.some((x) => x.id === stored)) return { id: stored, by: 'person' };
  const id = suggestLabel(caption, list);
  return { id, by: id ? 'caption' : null };
}

export type Track = 'none' | 'live' | 'pending' | 'error' | 'ended';
/** Ad figures go back this far, so an ad on a newer post that shows no spend has never run. */
export const FIGURES_DAYS = 90;

/** The tracker's five states. A switched-off ad has "ended" once it ran, and is "pending" before that. */
export function trackOf(state: AdState | 'none', spent: boolean, postAgeDays: number): Track {
  if (state === 'none' || state === 'live' || state === 'ended') return state;
  if (state === 'review') return 'pending';
  if (state === 'rejected') return 'error';
  return spent || postAgeDays > FIGURES_DAYS ? 'ended' : 'pending';
}

export interface MadeLog {
  campaignId?: string;
  adsetId?: string;
  inCampaign?: string;
  inAdset?: string;
  newIds?: string[];
  posts?: string[];
}
/**
 * What was made from here lately, and still has to be switched on: such objects are shown although they are off.
 * Ads are found by where they sit, not by number: TikTok lists a new ad under another number than it gave us.
 */
export function madeHere(logs: MadeLog[]) {
  const ids = new Set<string>();
  const sets = new Set<string>();
  const joined = new Set<string>();
  for (const a of logs) {
    for (const id of [a.campaignId, a.adsetId, a.inCampaign, a.inAdset, ...(a.newIds ?? [])]) if (id) ids.add(id);
    const set = a.adsetId ?? a.inAdset;
    if (!set) continue;
    // A new ad set: all its ads are new. An ad set that was already there: only the ads of these posts.
    if (a.adsetId && (a.campaignId || a.newIds?.includes(a.adsetId))) sets.add(set);
    else for (const p of a.posts ?? []) joined.add(`${set}:${p}`);
  }
  return {
    has: (id: string) => ids.has(id),
    hasAd: (ad: { external_id: string; parent_external_id: string | null; ig_media_id: string | null }) =>
      ids.has(ad.external_id) || (!!ad.parent_external_id && (sets.has(ad.parent_external_id) || joined.has(`${ad.parent_external_id}:${ad.ig_media_id}`))),
  };
}

export interface TwinPost {
  id: string;
  caption: string | null;
  postedAt: Date;
}
const TWIN_MS = 48 * 3_600_000;
const SAME_MOMENT_MS = 3 * 60_000;
const flat = (s: string | null) => tokens((s ?? '').slice(0, 300)).join(' ');

/**
 * One post shared to both apps is one post: an ad on it runs on both anyway.
 * Facebook id → the Instagram post it copies (same words within two days, or
 * the same few minutes when neither has words).
 */
export function twinsOf(facebook: TwinPost[], instagram: TwinPost[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  const ig = instagram.map((p) => ({ ...p, words: flat(p.caption) }));
  for (const f of facebook) {
    const words = flat(f.caption);
    let best: { id: string; gap: number } | null = null;
    for (const p of ig) {
      if (used.has(p.id) || p.words !== words) continue;
      const gap = Math.abs(p.postedAt.getTime() - f.postedAt.getTime());
      if (gap <= (words ? TWIN_MS : SAME_MOMENT_MS) && (!best || gap < best.gap)) best = { id: p.id, gap };
    }
    if (best) {
      out.set(f.id, best.id);
      used.add(best.id);
    }
  }
  return out;
}

/** A Facebook post's kind from its attachment and link. */
export function facebookKind(mediaType: string | null | undefined, permalink: string | null | undefined): 'reel' | 'video' | 'photo' | 'carousel' {
  if (/\/reel\//i.test(permalink ?? '')) return 'reel';
  if (/video/i.test(mediaType ?? '')) return 'video';
  return /album/i.test(mediaType ?? '') ? 'carousel' : 'photo';
}

/** The platform's own player, for when it gives no video file (licensed music). */
export function embedUrl(source: string, permalink: string | null): string | null {
  if (!permalink) return null;
  if (source === 'facebook') return /^https:\/\/(www\.)?facebook\.com\//i.test(permalink) ? `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(permalink)}&show_text=false` : null;
  const m = /instagram\.com\/(?:[^/]+\/)?(p|reel|reels|tv)\/([\w-]+)/i.exec(permalink);
  return m ? `https://www.instagram.com/${m[1].toLowerCase() === 'reels' ? 'reel' : m[1].toLowerCase()}/${m[2]}/embed` : null;
}

/** Meta answers an ad preview as an iframe tag; only its own address is used. */
export function previewSrc(html: string | null | undefined): string | null {
  const src = /<iframe[^>]*\ssrc="([^"]+)"/i.exec(html ?? '')?.[1]?.replace(/&amp;/g, '&');
  return src && /^https:\/\/(www|business)\.facebook\.com\//i.test(src) ? src : null;
}
