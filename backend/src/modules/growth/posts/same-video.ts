import { sameLook } from './looks';

/**
 * One video posted to several apps is one creative. Covers mostly differ between
 * apps, so the words decide and the picture settles it when words repeat.
 */
export interface AppPost {
  id: string;
  source: string;
  caption: string | null;
  postedAt: Date;
  look: string | null;
  /** A photo and a video are never the same creative, whatever the words. */
  video: boolean;
}

/** Real cross-posts are at most a few days apart. */
const WINDOW_MS = 72 * 3_600_000;
/** Shared by one tool in one go: then the closest one is the same video even when words repeat. */
const TOGETHER_MS = 2 * 60_000;
/** Which app a group is shown as: the first that is there. */
const ORDER = ['instagram', 'facebook', 'tiktok', 'youtube'];

const words = (s: string) => s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [];
interface Said {
  title: string[];
  numbers: string;
  long: boolean;
}

function said(caption: string | null): Said {
  const lines = (caption ?? '').split('\n').map(words).filter((l) => l.length);
  const body = lines.slice(1).flat().slice(0, 60);
  return { title: lines[0] ?? [], numbers: body.filter((w) => /^\d+$/.test(w)).join(' '), long: body.length > 0 };
}

/** Same first line, or one app cut it short. "Part 2" and "Part 8" further down are different videos. */
export function sameWords(a: Said, b: Said): boolean {
  const [s, l] = a.title.length <= b.title.length ? [a.title, b.title] : [b.title, a.title];
  if (!s.length || (s.length < 3 && s.length !== l.length) || s.some((w, i) => w !== l[i])) return false;
  return !a.long || !b.long || a.numbers === b.numbers;
}

/** Post id → id of the group's main post, for every post that shares its video with another app. At most one post per app in a group. */
export function sameVideos(posts: AppPost[]): Map<string, string> {
  const rows = posts.filter((p) => ORDER.includes(p.source)).map((p) => ({ ...p, t: p.postedAt.getTime(), said: said(p.caption) })).sort((a, b) => a.t - b.t);
  type R = (typeof rows)[number];
  const pairs: Array<{ a: R; b: R; gap: number; look: boolean }> = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length && rows[j].t - rows[i].t <= WINDOW_MS; j++) {
      const [a, b] = [rows[i], rows[j]];
      if (a.source !== b.source && a.video === b.video && sameWords(a.said, b.said)) pairs.push({ a, b, gap: b.t - a.t, look: sameLook(a.look, b.look) });
    }
  }
  const group = new Map<R, Set<R>>();
  const of = (r: R) => group.get(r) ?? new Set([r]);
  const free = (p: { a: R; b: R }) => {
    const [x, y] = [of(p.a), of(p.b)];
    return x !== y && ![...x].some((m) => [...y].some((n) => n.source === m.source));
  };
  const join = (p: { a: R; b: R }) => {
    const all = new Set([...of(p.a), ...of(p.b)]);
    for (const m of all) group.set(m, all);
  };
  const near = (x: { gap: number }, y: { gap: number }) => x.gap - y.gap;
  for (const p of pairs.filter((x) => x.look).sort(near)) if (free(p)) join(p);
  for (const p of pairs.filter((x) => x.gap <= TOGETHER_MS).sort(near)) if (free(p)) join(p);
  // The rest only when there is no other candidate on either side.
  const open = pairs.filter(free);
  const n = new Map<string, number>();
  const keys = (p: { a: R; b: R }) => [`${p.a.source}:${p.a.id}>${p.b.source}`, `${p.b.source}:${p.b.id}>${p.a.source}`];
  for (const p of open) for (const k of keys(p)) n.set(k, (n.get(k) ?? 0) + 1);
  for (const p of open.sort(near)) if (keys(p).every((k) => n.get(k) === 1) && free(p)) join(p);

  const out = new Map<string, string>();
  for (const all of new Set(group.values())) {
    const main = [...all].sort((x, y) => ORDER.indexOf(x.source) - ORDER.indexOf(y.source))[0];
    for (const m of all) out.set(m.id, main.id);
  }
  return out;
}
