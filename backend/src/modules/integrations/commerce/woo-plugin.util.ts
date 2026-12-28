/** Pure rules for the CodesApp WordPress plugin handshake (unit-tested in woo-plugin.spec.ts). */
import { createHash, timingSafeEqual } from 'crypto';

/** Canonical store address (https, no trailing slash, no query), or null. */
export function normalizeSite(raw: string | null | undefined): string | null {
  try {
    const u = new URL(String(raw ?? '').trim());
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.')) return null;
    if (/^[\d.]+$/.test(u.hostname) || /\.(local|internal|localhost)$/i.test(u.hostname)) return null;
    return `https://${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

/** Two store addresses are the same store (http/https, www and slashes ignored). */
export function sameSite(a: string | null | undefined, b: string | null | undefined): boolean {
  const key = (v: string | null | undefined) =>
    String(v ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
  return key(a) !== '' && key(a) === key(b);
}

/** Where the browser goes back to: only the wp-admin of the very site being connected. */
export function returnUrl(site: string, ret: string, params: Record<string, string>): string | null {
  try {
    const u = new URL(ret);
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    if (u.host.toLowerCase() !== new URL(site).host.toLowerCase()) return null;
    if (!u.pathname.endsWith('/wp-admin/admin.php') || u.searchParams.get('page') !== 'codesapp') return null;
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    u.hash = '';
    return u.toString();
  } catch {
    return null;
  }
}

export const sha256 = (v: string): string => createHash('sha256').update(v).digest('hex');

/** The caller of the exchange is the plugin that started the request. */
export function verifierMatches(verifier: string, challenge: string): boolean {
  const a = Buffer.from(sha256(verifier));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Signed plugin calls are only valid for ten minutes. */
export function freshTs(ts: unknown, nowMs = Date.now()): boolean {
  const t = Number(ts);
  return Number.isFinite(t) && Math.abs(nowMs / 1000 - t) <= 600;
}
