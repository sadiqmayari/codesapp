/**
 * Growth Lab memory rules — how the team knows it already did something.
 * Every action carries a fingerprint built from WHAT it touches; a new
 * candidate is a repeat when an earlier, non-rejected action with the same
 * key is inside that kind's cooldown. Pure, unit-tested.
 */

export const GL_KINDS = [
  'plan',
  'post',
  'video',
  'image',
  'ad_test',
  'ad_scale',
  'ad_cut',
  'ad_patch',
  'broadcast',
  'seo_product',
  'seo_page',
  'seo_article',
  'offer',
  'brief',
  'launch_step',
] as const;
export type GlKind = (typeof GL_KINDS)[number];

export interface FingerprintParts {
  kind: GlKind;
  /** The object it touches: product gid / segment id / campaign id / page handle… */
  target?: string | number | null;
  /** Angle / hook family / concept (normalised). */
  angle?: string | null;
}

/** Lower-case, words only, first 6 words — so "Eid Restock!!" and "eid restock" match. */
export function normAngle(s: string | null | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .join('-');
}

export function fingerprint(p: FingerprintParts): string {
  const t = p.target == null || p.target === '' ? '-' : String(p.target).slice(0, 80);
  const a = normAngle(p.angle) || '-';
  return `${p.kind}|${t}|${a}`.slice(0, 191);
}

export function parseFingerprint(fp: string): { kind: string; target: string; angle: string } {
  const [kind = '', target = '-', angle = '-'] = fp.split('|');
  return { kind, target, angle };
}

/**
 * Cooldown per kind, in days. `target` = same object, `angle` = same
 * angle/hook for ANY object of that kind.
 */
export const COOLDOWNS: Record<GlKind, { target: number; angle: number }> = {
  plan: { target: 6, angle: 0 },
  post: { target: 10, angle: 14 },
  video: { target: 21, angle: 21 },
  image: { target: 10, angle: 14 },
  ad_test: { target: 21, angle: 21 },
  ad_scale: { target: 3, angle: 0 },
  ad_cut: { target: 3, angle: 0 },
  ad_patch: { target: 3, angle: 0 },
  broadcast: { target: 14, angle: 21 },
  seo_product: { target: 30, angle: 0 },
  seo_page: { target: 30, angle: 0 },
  seo_article: { target: 60, angle: 60 },
  offer: { target: 21, angle: 30 },
  brief: { target: 6, angle: 0 },
  launch_step: { target: 3650, angle: 0 },
};

/** Statuses that count as "done or about to be done" — rejected/failed/undone don't block. */
const LIVE = new Set(['proposed', 'approved', 'running', 'done']);

export interface HistoryItem {
  fingerprint: string;
  status: string;
  created_at: Date;
}

export interface RepeatVerdict {
  repeat: boolean;
  reason: string | null;
  /** When the same thing may be done again. */
  freeAt: Date | null;
}

const DAY = 86_400_000;

export function isRepeat(candidate: string, history: HistoryItem[], now: Date): RepeatVerdict {
  const c = parseFingerprint(candidate);
  const cd = COOLDOWNS[c.kind as GlKind];
  if (!cd) return { repeat: false, reason: null, freeAt: null };
  let worst: RepeatVerdict = { repeat: false, reason: null, freeAt: null };
  for (const h of history) {
    if (!LIVE.has(h.status)) continue;
    const p = parseFingerprint(h.fingerprint);
    if (p.kind !== c.kind) continue;
    const ageDays = (now.getTime() - h.created_at.getTime()) / DAY;
    const sameTarget = c.target !== '-' && p.target === c.target;
    const sameAngle = c.angle !== '-' && p.angle === c.angle;
    let window = 0;
    let why = '';
    if (sameTarget && cd.target > 0 && ageDays < cd.target) {
      window = cd.target;
      why = `Same ${label(c.kind)} target ${Math.floor(ageDays)} days ago (wait ${cd.target})`;
    } else if (sameAngle && cd.angle > 0 && ageDays < cd.angle) {
      window = cd.angle;
      why = `Same angle used ${Math.floor(ageDays)} days ago (wait ${cd.angle})`;
    }
    if (!window) continue;
    const freeAt = new Date(h.created_at.getTime() + window * DAY);
    if (!worst.freeAt || freeAt > worst.freeAt) worst = { repeat: true, reason: why, freeAt };
  }
  return worst;
}

function label(kind: string): string {
  return kind.replace(/_/g, ' ');
}

/** Angles used most recently first (for the writer's "do not repeat" list). */
export function recentAngles(history: HistoryItem[], kinds: GlKind[], max = 12): string[] {
  const out: string[] = [];
  for (const h of [...history].sort((a, b) => b.created_at.getTime() - a.created_at.getTime())) {
    const p = parseFingerprint(h.fingerprint);
    if (!kinds.includes(p.kind as GlKind) || p.angle === '-' || !LIVE.has(h.status)) continue;
    if (!out.includes(p.angle)) out.push(p.angle);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Lessons offered to prompts: owner "never do" first, pinned next, then the
 * most confident unexpired lessons. Each text appears once.
 */
export function lessonsForPrompt<T extends { kind: string; text: string; pinned: boolean; confidence: number; expires_at: Date | null }>(
  rows: T[],
  now: Date,
  max = 15,
): T[] {
  const live = rows.filter((r) => !r.expires_at || r.expires_at > now);
  const rank = (r: T) => (r.kind === 'never_do' ? 0 : r.pinned ? 1 : r.kind === 'recipe' ? 2 : 3);
  const seen = new Set<string>();
  return [...live]
    .sort((a, b) => rank(a) - rank(b) || b.confidence - a.confidence)
    .filter((r) => {
      const k = r.text.trim().toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, max);
}
