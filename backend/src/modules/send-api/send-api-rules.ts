import { createHmac, timingSafeEqual } from 'crypto';
import { canonContactPhone, isValidContactPhone } from '../../common/utils/contact-phone';
import { isoOfCanonPhone, parseCountries, sameDialCountry } from '../pr/pr-rules';

/**
 * Sending API rules (pure, unit-tested send-api-rules.spec.ts). A tenant's own
 * system signs each request; the signature decides whose key it is.
 */
export const MAX_SKEW_SEC = 300;
export const MIN_SECRET = 32;
export const CODES_PER_NUMBER = 5;
export const CODES_WINDOW_SEC = 900;
export const KEY_PER_MINUTE = 300;
/** The quiz waits 15 s, so the call to Meta must end before that. */
export const META_TIMEOUT_MS = 12_000;
export const LOG_DAYS = 30;

export function sign(secret: string, timestamp: string, rawBody: Buffer): Buffer {
  return createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest();
}

export function freshTimestamp(timestamp: string | undefined, nowMs = Date.now()): boolean {
  if (!timestamp || !/^\d{1,12}$/.test(timestamp)) return false;
  return Math.abs(nowMs / 1000 - Number(timestamp)) <= MAX_SKEW_SEC;
}

/** The key whose secret made this signature, or null. */
export function matchKey<K extends { secret: string }>(
  keys: K[],
  timestamp: string,
  rawBody: Buffer,
  signature: string | undefined,
): K | null {
  const hex = String(signature ?? '').replace(/^sha256=/, '');
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const got = Buffer.from(hex, 'hex');
  for (const k of keys) if (timingSafeEqual(sign(k.secret, timestamp, rawBody), got)) return k;
  return null;
}

/** ISO-2 list a key may message: its own list, else the workspace's country. */
export function keyCountries(raw: unknown, tenantIso: string): string[] {
  const list = parseCountries(raw);
  return list.length ? list : [tenantIso];
}

export type NumberCheck = { ok: true; phone: string } | { ok: false; message: string };

/** International digits only (923001234567), in an allowed country. */
export function checkNumber(raw: unknown, countries: string[]): NumberCheck {
  const bad = { ok: false as const, message: '"to" must be a mobile number in international digits, like 923001234567' };
  if (typeof raw !== 'string' || !/^\d{7,15}$/.test(raw) || !isValidContactPhone(raw)) return bad;
  const iso = isoOfCanonPhone(raw);
  if (!iso || !countries.some((c) => sameDialCountry(c, iso))) {
    return { ok: false, message: 'This key may not send to that country' };
  }
  // Pakistan: mobiles only, exact length.
  if (iso === 'PK' && !/^923\d{9}$/.test(raw)) return bad;
  return { ok: true, phone: canonContactPhone('+' + raw) };
}

/** /otp takes 6 digits; /messages accepts any code Meta does (≤ 15 characters). */
export const isSixDigits = (v: unknown): v is string => typeof v === 'string' && /^\d{6}$/.test(v);
export const isCode = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9]{4,15}$/.test(v);

/** Meta wants the code twice: in the text and in the copy button. */
export function codeComponents(code: string): unknown[] {
  return [
    { type: 'body', parameters: [{ type: 'text', text: code }] },
    { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
  ];
}

/** ["Ali", "#1042"] or {"1": "Ali"} → {"1": "Ali", "2": "#1042"}; null = not valid. */
export function readVariables(raw: unknown): Record<string, string> | null {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object') return null;
  const entries: [string, unknown][] = Array.isArray(raw)
    ? raw.map((v, i) => [String(i + 1), v])
    : Object.entries(raw as Record<string, unknown>);
  if (entries.length > 30) return null;
  const out: Record<string, string> = {};
  for (const [k, v] of entries) {
    if (!/^\d{1,2}$/.test(k) || (typeof v !== 'string' && typeof v !== 'number')) return null;
    const s = String(v);
    if (s.length > 1024) return null;
    out[k] = s;
  }
  return out;
}

export function maskPhone(phone: string): string {
  return phone.length < 8 ? '****' : `${phone.slice(0, 4)}****${phone.slice(-3)}`;
}

/** Remove a secret value from text that may be logged or stored. */
export function redact(text: string, value?: string | null): string {
  return value ? text.split(value).join('******') : text;
}

const RANK: Record<string, number> = { accepted: 0, sent: 1, delivered: 2, read: 3 };

/** Next log status for a WhatsApp delivery update; null = nothing to change. */
export function nextSendStatus(current: string, incoming: string): string | null {
  if (current === 'failed' || current === incoming) return null;
  if (incoming === 'failed') return 'failed';
  const to = RANK[incoming];
  return to !== undefined && to > (RANK[current] ?? 0) ? incoming : null;
}
