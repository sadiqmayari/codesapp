/**
 * Creative studio — pure rules (no I/O). Unit-tested in studio-math.spec.ts.
 * Channel limits, text cleaning, LinkedIn "little text" escaping, X length
 * counting, schedule slots, content-mix and saying rotation, status roll-up.
 */

export const CHANNELS = ['linkedin_page', 'linkedin_profile', 'facebook', 'instagram', 'x', 'tiktok'] as const;
export type Channel = (typeof CHANNELS)[number];
export const isChannel = (v: unknown): v is Channel => typeof v === 'string' && (CHANNELS as readonly string[]).includes(v);

export const CHANNEL_LABEL: Record<Channel, string> = {
  linkedin_page: 'LinkedIn page',
  linkedin_profile: 'LinkedIn profile',
  facebook: 'Facebook',
  instagram: 'Instagram',
  x: 'X',
  tiktok: 'TikTok',
};

export type Aspect = '1:1' | '4:5' | '16:9' | '9:16';
export const ASPECT_SIZE: Record<Aspect, [number, number]> = {
  '1:1': [1200, 1200],
  '4:5': [1080, 1350],
  '16:9': [1600, 900],
  '9:16': [1080, 1920],
};

export interface ChannelRule {
  maxChars: number;
  maxHashtags: number;
  aspect: Aspect;
  /** Counted the X way (weighted code points, URLs = 23). */
  xCount?: boolean;
  titleMax?: number;
}

export const CHANNEL_RULES: Record<Channel, ChannelRule> = {
  linkedin_page: { maxChars: 3000, maxHashtags: 3, aspect: '1:1' },
  linkedin_profile: { maxChars: 3000, maxHashtags: 3, aspect: '1:1' },
  facebook: { maxChars: 5000, maxHashtags: 3, aspect: '1:1' },
  instagram: { maxChars: 2200, maxHashtags: 10, aspect: '4:5' },
  x: { maxChars: 280, maxHashtags: 2, aspect: '1:1', xCount: true },
  tiktok: { maxChars: 2200, maxHashtags: 5, aspect: '9:16', titleMax: 90 },
};

export const KINDS = ['market', 'data', 'product', 'story'] as const;
export type Kind = (typeof KINDS)[number];
export const isKind = (v: unknown): v is Kind => typeof v === 'string' && (KINDS as readonly string[]).includes(v);

// ── text ────────────────────────────────────────────────────────────────

const URL_RE = /https?:\/\/[^\s]+/g;

/** Weight of one code point the way X counts it (most Latin = 1, CJK/emoji = 2). */
function xWeight(cp: number): number {
  if (cp <= 0x10ff) return 1;
  if ((cp >= 0x2000 && cp <= 0x200d) || (cp >= 0x2010 && cp <= 0x201f) || (cp >= 0x2032 && cp <= 0x2037)) return 1;
  return 2;
}

/** Length of a tweet as X counts it: URLs = 23, emoji/CJK = 2. */
export function xLength(text: string): number {
  let n = 0;
  const withoutUrls = text.replace(URL_RE, () => {
    n += 23;
    return '';
  });
  // A ZWJ emoji sequence counts once (2), so drop joiners + variation selectors.
  const t = withoutUrls.replace(/[‍️]/g, '');
  for (const ch of t) n += xWeight(ch.codePointAt(0) ?? 0);
  return n;
}

export function channelLength(channel: Channel, text: string): number {
  return CHANNEL_RULES[channel].xCount ? xLength(text) : [...text].length;
}

/** Strip markdown the model sometimes writes (**bold**, # headings, `code`). */
export function stripMarkdown(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/(^|\s)\*(\S[^*\n]*?\S|\S)\*(?=\s|$|[.,!?])/g, '$1$2')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const HASHTAG_RE = /(^|\s)#([\p{L}\p{N}_]+)/gu;

export function hashtagsOf(text: string): string[] {
  return [...text.matchAll(HASHTAG_RE)].map((m) => m[2]);
}

/** Keep the first `max` hashtags; later ones lose their `#` but keep the word only if mid-sentence. */
function limitHashtags(text: string, max: number): string {
  let seen = 0;
  const out = text.replace(HASHTAG_RE, (all, pre: string, tag: string) => {
    seen += 1;
    return seen <= max ? all : `${pre}${tag}`;
  });
  // A trailing line that is now only bare words from dropped tags → remove those words.
  return out.replace(/[ \t]+$/gm, '').trim();
}

function truncate(text: string, channel: Channel, max: number): string {
  if (channelLength(channel, text) <= max) return text;
  let cut = text;
  while (cut.length && channelLength(channel, cut + '…') > max) {
    const sp = cut.lastIndexOf(' ', cut.length - 2);
    cut = sp > max * 0.5 ? cut.slice(0, sp) : cut.slice(0, -1);
  }
  return cut.replace(/[\s,;:–—-]+$/, '') + '…';
}

/** Links X turns into a link card: http(s) URLs and bare domains (codentra.pk, apps.codentra.pk/x). */
const X_LINK_RE = /(?:https?:\/\/\S+|\b(?:[a-z0-9-]+\.)+(?:com|pk|io|ai|app|co|net|org|dev|me|ly)\b(?:\/\S*)?)/gi;

/** True when an X post contains a link — X bills a post with a link ~13× a plain one. */
export function hasXLink(text: string): boolean {
  return new RegExp(X_LINK_RE.source, 'i').test(text);
}

/** Remove links from an X post, plus a lead-in ("Link:", "→", "👉") left dangling at the end of a line. */
export function stripXLinks(text: string): string {
  return text
    .replace(X_LINK_RE, '\u0000')
    // Drop a lead-in that pointed at the removed link ("Link: ", "👉 ", "Read more →").
    .replace(/(?:(?:link|learn more|read more|more|visit|see)(?:\s+(?:here|at))?)?[ \t]*(?:[:→👉-][ \t]*)*\u0000/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Clean + fit a variant to its channel's limits. */
export function cleanForChannel(channel: Channel, text: string): string {
  const rule = CHANNEL_RULES[channel];
  let t = stripMarkdown(text);
  if (channel === 'x') t = stripXLinks(t);
  t = limitHashtags(t, rule.maxHashtags);
  return truncate(t, channel, rule.maxChars);
}

/** Problems that stop a variant from posting (empty = ok). */
export function variantProblems(channel: Channel, text: string, hasImage: boolean): string[] {
  const rule = CHANNEL_RULES[channel];
  const out: string[] = [];
  if (!text.trim()) out.push('Text is empty');
  const len = channelLength(channel, text);
  if (len > rule.maxChars) out.push(`${CHANNEL_LABEL[channel]}: ${len} / ${rule.maxChars} characters`);
  if (hashtagsOf(text).length > rule.maxHashtags) out.push(`${CHANNEL_LABEL[channel]}: at most ${rule.maxHashtags} hashtags`);
  if (channel === 'x' && hasXLink(text)) out.push('X: remove the link (X charges about 13× more for a post with a link)');
  if ((channel === 'instagram' || channel === 'tiktok') && !hasImage) out.push(`${CHANNEL_LABEL[channel]} needs an image`);
  return out;
}

/**
 * LinkedIn Posts API "little text": reserved characters must be escaped, and a
 * hashtag only stays a hashtag as `{hashtag|\#|word}`.
 */
export function linkedinLittleText(text: string): string {
  const tags: string[] = [];
  const marked = text.replace(HASHTAG_RE, (_all, pre: string, tag: string) => {
    tags.push(tag);
    return `${pre}\u0000${tags.length - 1}\u0000`;
  });
  const escaped = marked.replace(/[\\|{}@[\]()<>#*_~]/g, (c) => `\\${c}`);
  return escaped.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => `{hashtag|\\#|${tags[Number(i)]}}`);
}

// ── schedule ────────────────────────────────────────────────────────────

export const PKT_OFFSET_MIN = 300;

export interface Slot {
  id: string;
  /** 0 = Sunday … 6 = Saturday (Pakistan time). */
  days: number[];
  /** "HH:MM" Pakistan time. */
  time: string;
  channels: Channel[];
}

export interface SlotAt {
  slotId: string;
  at: Date;
  channels: Channel[];
}

export function parseHHMM(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Every slot instant after `now` within `horizonDays` (Pakistan time), soonest first. */
export function nextSlots(slots: Slot[], now: Date, horizonDays: number): SlotAt[] {
  const out: SlotAt[] = [];
  const nowLocal = new Date(now.getTime() + PKT_OFFSET_MIN * 60_000);
  const baseDay = Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), nowLocal.getUTCDate());
  for (let d = 0; d <= horizonDays; d += 1) {
    const dayStart = baseDay + d * 86_400_000;
    const dow = new Date(dayStart).getUTCDay();
    for (const s of slots) {
      const min = parseHHMM(s.time);
      if (min == null || !s.days.includes(dow) || !s.channels.length) continue;
      const at = new Date(dayStart + min * 60_000 - PKT_OFFSET_MIN * 60_000);
      if (at.getTime() <= now.getTime()) continue;
      if (at.getTime() > now.getTime() + horizonDays * 86_400_000 + 86_400_000) continue;
      out.push({ slotId: s.id, at, channels: [...s.channels] });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

// ── content mix ─────────────────────────────────────────────────────────

export type Mix = Record<Kind, number>;
export const DEFAULT_MIX: Mix = { market: 45, data: 30, product: 15, story: 10 };

/**
 * Weighted pick that never makes a 3rd post of the same kind in a row and
 * leans away from kinds already over their share in the recent posts.
 * `rand` in [0,1) — injectable for tests.
 */
export function pickKind(mix: Mix, recent: Kind[], rand: number): Kind {
  const last2 = recent.slice(0, 2);
  const blocked = last2.length === 2 && last2[0] === last2[1] ? last2[0] : null;
  const total = KINDS.reduce((a, k) => a + Math.max(0, mix[k] ?? 0), 0) || 1;
  const recentN = recent.slice(0, 10);
  const weights = KINDS.map((k) => {
    if (k === blocked) return 0;
    const share = Math.max(0, mix[k] ?? 0) / total;
    const seen = recentN.length ? recentN.filter((r) => r === k).length / recentN.length : 0;
    // Under its share → boosted, over → damped.
    return share * Math.max(0.2, 1 + (share - seen) * 2);
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return KINDS.find((k) => k !== blocked) ?? 'market';
  let r = rand * sum;
  for (let i = 0; i < KINDS.length; i += 1) {
    r -= weights[i];
    if (r < 0) return KINDS[i];
  }
  return KINDS[KINDS.length - 1];
}

export interface SayingLite {
  id: number;
  used_count: number;
  last_used_at: Date | null;
}

/** Least-used saying, oldest use first, skipping the ones used in the last few posts. */
export function pickSaying<T extends SayingLite>(sayings: T[], recentIds: number[]): T | null {
  if (!sayings.length) return null;
  const pool = sayings.filter((s) => !recentIds.includes(s.id));
  const list = pool.length ? pool : sayings;
  return [...list].sort((a, b) => {
    if (a.used_count !== b.used_count) return a.used_count - b.used_count;
    const at = a.last_used_at?.getTime() ?? 0;
    const bt = b.last_used_at?.getTime() ?? 0;
    return at - bt || a.id - b.id;
  })[0];
}

// ── images ──────────────────────────────────────────────────────────────

export type ImageMode = 'auto' | 'card' | 'ai' | 'none';
export type ImageSource = 'card' | 'ai' | 'upload';

export function chooseImageSource(kind: Kind, mode: ImageMode, aiAvailable: boolean): 'card' | 'ai' | null {
  if (mode === 'none') return null;
  if (mode === 'card') return 'card';
  if (mode === 'ai') return aiAvailable ? 'ai' : 'card';
  if (kind === 'data' || kind === 'product') return 'card';
  return aiAvailable ? 'ai' : 'card';
}

// ── privacy ─────────────────────────────────────────────────────────────

export const FACT_MIN_TENANTS = 3;
export const FACT_MIN_SAMPLE = 200;

/** A platform number is shareable only when enough stores and parcels sit behind it. */
export function factShareable(tenants: number, sample: number): boolean {
  return tenants >= FACT_MIN_TENANTS && sample >= FACT_MIN_SAMPLE;
}

/** Round a percentage for public use (whole points). */
export const roundPct = (v: number) => Math.round(v);

/** Round a count for public use ("9,800" not "9,813"). */
export function roundCount(n: number): number {
  if (n < 100) return n;
  if (n < 1000) return Math.round(n / 10) * 10;
  if (n < 10_000) return Math.round(n / 100) * 100;
  return Math.round(n / 1000) * 1000;
}

// ── status ──────────────────────────────────────────────────────────────

export function rollupStatus(variants: Array<{ enabled: boolean; status: string }>): 'published' | 'partial' | 'failed' | 'publishing' {
  const on = variants.filter((v) => v.enabled && v.status !== 'skipped');
  if (!on.length) return 'failed';
  if (on.some((v) => v.status === 'pending' || v.status === 'publishing')) return 'publishing';
  const ok = on.filter((v) => v.status === 'published').length;
  if (ok === on.length) return 'published';
  return ok > 0 ? 'partial' : 'failed';
}

/**
 * LinkedIn REST version (YYYYMM). LinkedIn keeps each monthly version ~12 months,
 * so a hard-coded one expires ("Requested version … is not active"). Default =
 * two months back (always released, never near expiry); an env override wins.
 */
export function linkedinVersionFor(now: Date, override?: string | null): string {
  if (override && /^\d{6}$/.test(override.trim())) return override.trim();
  return olderLinkedinVersion(`${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`, 2);
}

/** The YYYYMM version `months` before `version`. */
export function olderLinkedinVersion(version: string, months = 1): string {
  const y = Number(version.slice(0, 4));
  const m = Number(version.slice(4, 6)) - 1 - months;
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** LinkedIn's "this version is retired / not released" answer. */
export function isLinkedinVersionError(status: number, message: string): boolean {
  return (status === 426 || status === 400) && /version/i.test(message) && /not active|nonexistent|deprecated|sunset|not found/i.test(message);
}

/** Theme of a fact key: "chats_peak_hour" → "chats", "city_rto:lahore" → "city". */
export function factFamily(key: string): string {
  return key.split(/[:_]/)[0] ?? key;
}

/**
 * Facts offered to the writer for the next post, so two posts in a row don't
 * tell the same story. `recentUsed` = fact keys of earlier posts, newest first.
 * Drops any fact used in the last `keyWindow` posts and any fact whose theme
 * (factFamily) was used in the last `familyWindow` posts. If that leaves fewer
 * than `min`, the least recently used facts come back.
 */
export function freshFacts<T extends { key: string }>(
  facts: T[],
  recentUsed: string[][],
  opts: { keyWindow?: number; familyWindow?: number; min?: number } = {},
): T[] {
  const keyWindow = opts.keyWindow ?? 6;
  const familyWindow = opts.familyWindow ?? 2;
  const min = opts.min ?? 3;
  const usedKeys = new Set(recentUsed.slice(0, keyWindow).flat());
  const usedFamilies = new Set(recentUsed.slice(0, familyWindow).flat().map(factFamily));
  const fresh = facts.filter((f) => !usedKeys.has(f.key) && !usedFamilies.has(factFamily(f.key)));
  if (fresh.length >= min) return fresh;
  // Not enough: add back the facts used longest ago (never-used first).
  const lastUse = (key: string) => {
    const i = recentUsed.findIndex((keys) => keys.includes(key));
    return i < 0 ? Number.POSITIVE_INFINITY : i;
  };
  const rest = facts.filter((f) => !fresh.includes(f)).sort((a, b) => lastUse(b.key) - lastUse(a.key));
  return [...fresh, ...rest.slice(0, min - fresh.length)];
}
