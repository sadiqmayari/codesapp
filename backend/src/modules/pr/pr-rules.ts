import { randomInt } from 'crypto';
import { DIAL_CODES } from '../../common/utils/phone';
import { canonContactPhone, isValidContactPhone } from '../../common/utils/contact-phone';

/**
 * PR public-form rules — the ONE place for: the WhatsApp verify code, which
 * countries a campaign accepts, the review flags shown to the PR team and the
 * duplicate key. Pure + unit-tested (pr-rules.spec.ts).
 */

// No 0/O/1/I so a code typed by hand can't be misread.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_RE = /\bPR-?([A-HJ-NP-Z2-9]{5})\b/i;

/** A fresh verify code, e.g. "PR-7K3Q9". */
export function newVerifyCode(): string {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `PR-${s}`;
}

/** The code inside a WhatsApp message ("PR code PR-7K3Q9", "pr-7k3q9"), or null. */
export function parseVerifyCode(text: string | null | undefined): string | null {
  const m = CODE_RE.exec(String(text ?? ''));
  return m ? `PR-${m[1].toUpperCase()}` : null;
}

/** Calling code → ISO-2, longest code first ("1" is US — Canada shares it). */
const DIAL_TO_ISO: Array<[string, string]> = (() => {
  const seen = new Map<string, string>();
  for (const [iso, dial] of Object.entries(DIAL_CODES)) {
    if (!seen.has(dial) || iso === 'US') seen.set(dial, iso);
  }
  return [...seen.entries()].sort((a, b) => b[0].length - a[0].length);
})();

/** ISO-2 of a canonical (international digits) phone, or null when unknown. */
export function isoOfCanonPhone(canon: string): string | null {
  if (!canon) return null;
  for (const [dial, iso] of DIAL_TO_ISO) if (canon.startsWith(dial)) return iso;
  return null;
}

/** Same calling code = same "phone country" (US/CA share +1). */
export function sameDialCountry(a: string, b: string): boolean {
  return a === b || (!!DIAL_CODES[a] && DIAL_CODES[a] === DIAL_CODES[b]);
}

export type PhoneCheck =
  | { ok: true; canon: string; country: string | null }
  | { ok: false; reason: 'invalid' | 'country'; canon: string; country: string | null };

/**
 * The typed phone, canonicalised with the TENANT's country, checked against the
 * campaign's allowed countries. Empty allow-list = every country.
 */
export function checkPhone(raw: string, tenantIso: string, allowed: string[]): PhoneCheck {
  const canon = canonContactPhone(raw, tenantIso);
  if (!isValidContactPhone(canon)) return { ok: false, reason: 'invalid', canon, country: null };
  const country = isoOfCanonPhone(canon);
  if (allowed.length && !(country && allowed.some((c) => sameDialCountry(c, country)))) {
    return { ok: false, reason: 'country', canon, country };
  }
  return { ok: true, canon, country };
}

/** Normalise a stored allow-list (JSON) to upper-case ISO-2 codes. */
export function parseCountries(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const v of raw) {
    const s = String(v ?? '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(s)) out.add(s);
  }
  return [...out].slice(0, 60);
}

/** The countries a campaign accepts: its own list, else the tenant's country. */
export function campaignCountries(raw: unknown, tenantIso: string): string[] {
  const list = parseCountries(raw);
  return list.length ? list : [tenantIso];
}

export type LocationCheck = { flag: 'location_outside' | 'location_unknown' | null; block: boolean };

/** Visitor location (from Cloudflare) vs the campaign; blocks only when strict. */
export function checkLocation(ipCountry: string | null, allowed: string[], strict: boolean): LocationCheck {
  // No Cloudflare in front (pr.codentra.pk is DNS-only today) = no location
  // signal at all: no flag, never a block.
  if (!ipCountry) return { flag: null, block: false };
  const c = ipCountry.toUpperCase();
  // Cloudflare sends XX (unknown) / T1 (Tor).
  if (c === 'T1') return { flag: 'location_outside', block: strict };
  if (!/^[A-Z]{2}$/.test(c) || c === 'XX') return { flag: 'location_unknown', block: false };
  if (!allowed.length || allowed.includes(c)) return { flag: null, block: false };
  return { flag: 'location_outside', block: strict };
}

/** Instagram profile link or @handle → bare lower-case handle, or '' when none. */
export function instagramHandle(raw: string | null | undefined): string {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  const url = /instagram\.com\/([^/?#\s]+)/i.exec(s);
  if (url) s = url[1];
  s = s.replace(/^@+/, '').toLowerCase();
  if (['p', 'reel', 'reels', 'stories', 'explore', 'accounts'].includes(s)) return '';
  return /^[a-z0-9._]{1,30}$/.test(s) ? s : '';
}

export type PrFlag =
  | 'phone_changed'
  | 'location_outside'
  | 'location_unknown'
  | 'low_followers'
  | 'repeat_no_show'
  | 'blacklisted';

export const FLAG_LABEL: Record<PrFlag, string> = {
  phone_changed: 'WhatsApp number differs from the one typed',
  location_outside: 'Applied from outside the campaign countries',
  location_unknown: 'Location unknown',
  low_followers: 'Below the campaign minimum followers',
  repeat_no_show: 'Did not post for an earlier package',
  blacklisted: 'Blacklisted creator',
};

/** Unique, ordered flag list. */
export function mergeFlags(...lists: Array<Array<PrFlag | null | undefined> | null | undefined>): PrFlag[] {
  const out: PrFlag[] = [];
  for (const l of lists) for (const f of l ?? []) if (f && !out.includes(f)) out.push(f);
  return out;
}

/** Why the form can't take applications right now, or null when it can. */
export function closedReason(
  c: { closes_at: Date | null; max_submissions: number | null },
  verifiedCount: number,
  now = new Date(),
): string | null {
  if (c.closes_at && c.closes_at.getTime() <= now.getTime()) return 'Applications for this campaign are closed.';
  if (c.max_submissions && c.max_submissions > 0 && verifiedCount >= c.max_submissions) {
    return 'This campaign has received all the applications it needs.';
  }
  return null;
}

/** Statuses that count as "already applied" (declined people may try again). */
export const LIVE_STATUSES = ['new', 'approved', 'sent'] as const;
/** How long a verify code stays valid. */
export const VERIFY_TTL_MS = 72 * 3600_000;
/** Unverified rows older than this are deleted. */
export const UNVERIFIED_PURGE_MS = 7 * 24 * 3600_000;
/** Faster than this from page open to submit = a script. */
export const MIN_FILL_MS = 8_000;
