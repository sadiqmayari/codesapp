import { createHash } from 'crypto';
import { DIAL_CODES } from './phone';
import { canonContactPhone, isValidContactPhone } from './contact-phone';

/**
 * Customer registry (super-admin `customers` table) — the ONE rule for how a
 * person's phone becomes the registry key, and how order rows are folded onto
 * that key. Pure + unit-tested (registry-phone.spec.ts).
 *
 * Key = the contact canonical form (international digits, no '+'), resolved
 * with the TENANT's own country — so a WhatsApp id `971501234567` and a Shopify
 * `+971 50 123 4567` are the same person, and a local `0300…` only gets +92 when
 * the tenant is Pakistani.
 */

/** Tenant `default_country_code` ('PK' or '92' or null) → ISO-2 used for dialling. */
export function countryIsoOf(code: string | null | undefined): string {
  const s = String(code ?? '').trim();
  if (/^[A-Za-z]{2}$/.test(s) && DIAL_CODES[s.toUpperCase()]) return s.toUpperCase();
  const d = s.replace(/\D/g, '');
  if (d) {
    if (d === '92') return 'PK';
    if (d === '1') return 'US';
    const hit = Object.entries(DIAL_CODES).find(([, v]) => v === d);
    if (hit) return hit[0];
  }
  return 'PK';
}

/** Registry key for a raw phone, or '' when it isn't a usable number. */
export function registryKey(raw: string | null | undefined, iso = 'PK'): string {
  const k = canonContactPhone(raw, iso);
  return isValidContactPhone(k) ? k : '';
}

/**
 * Repair a key written by the OLD registry code, which ran every number through
 * a Pakistan-default normaliser: a bare foreign WhatsApp id `971501234567`
 * became `+92971501234567`. A real Pakistani number is at most 12 digits
 * (92 + 10), so a 13+ digit `92…` that doesn't continue with a mobile `3` and
 * does continue with another country's dial code is that bug.
 */
export function repairLegacyKey(stored: string | null | undefined): string {
  const d = String(stored ?? '').replace(/\D/g, '');
  if (d.length > 12 && d.startsWith('92') && !d.startsWith('923')) {
    const rest = d.slice(2);
    const dials = Object.values(DIAL_CODES).filter((v) => v !== '92');
    if (dials.some((v) => rest.startsWith(v)) && isValidContactPhone(rest)) return rest;
  }
  return isValidContactPhone(d) ? d : '';
}

/**
 * Every spelling an order mirror row may carry for this key (Shopify stores the
 * phone as typed): canonical, '+', '00', and the national forms with and
 * without the trunk 0. Used as `phone IN (…)` so the (company_id, phone) index
 * still applies.
 */
export function orderPhoneVariants(key: string, iso = 'PK', raw?: string | null): string[] {
  const set = new Set<string>();
  if (key) {
    set.add(key);
    set.add('+' + key);
    set.add('00' + key);
    const dial = DIAL_CODES[iso] ?? '92';
    if (key.startsWith(dial)) {
      const nat = key.slice(dial.length);
      set.add('0' + nat);
      set.add(nat);
      set.add(`+${dial} ${nat}`);
    }
  }
  const r = String(raw ?? '').trim();
  if (r) set.add(r);
  return [...set].filter((v) => v.length <= 32);
}

/** Stored phone of an erased person (no way back to the number). */
export function erasedPhone(key: string): string {
  return 'erased:' + createHash('sha256').update(key).digest('hex').slice(0, 24);
}

export interface OrderPhoneRow {
  phone: string | null;
  orders: unknown;
  kept_orders: unknown;
  cancelled_orders: unknown;
  returned_orders: unknown;
  gross: unknown;
  net: unknown;
  first_at: Date | string | null;
  last_at: Date | string | null;
  /** `YYYYMMDDhhmmss|order_name|currency` of the newest order (MAX over CONCAT). */
  latest: string | null;
}

export interface FoldedMetrics {
  key: string;
  orders: number;
  kept: number;
  cancelled: number;
  returned: number;
  gross: number;
  net: number;
  firstAt: Date | null;
  lastAt: Date | null;
  lastName: string | null;
  currency: string | null;
  latestStamp: string;
}

const n = (v: unknown) => {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};
const d = (v: Date | string | null) => (v ? new Date(v) : null);

/** Fold per-raw-phone aggregates onto registry keys (one row per person). */
export function foldOrderRows(rows: OrderPhoneRow[], iso = 'PK'): Map<string, FoldedMetrics> {
  const out = new Map<string, FoldedMetrics>();
  for (const r of rows) {
    const key = registryKey(r.phone, iso);
    if (!key) continue;
    const cur = out.get(key) ?? {
      key, orders: 0, kept: 0, cancelled: 0, returned: 0, gross: 0, net: 0,
      firstAt: null, lastAt: null, lastName: null, currency: null, latestStamp: '',
    };
    cur.orders += n(r.orders);
    cur.kept += n(r.kept_orders);
    cur.cancelled += n(r.cancelled_orders);
    cur.returned += n(r.returned_orders);
    cur.gross += n(r.gross);
    cur.net += n(r.net);
    const f = d(r.first_at);
    const l = d(r.last_at);
    if (f && (!cur.firstAt || f < cur.firstAt)) cur.firstAt = f;
    if (l && (!cur.lastAt || l > cur.lastAt)) cur.lastAt = l;
    const latest = String(r.latest ?? '');
    if (latest && latest > cur.latestStamp) {
      const [, name, currency] = latest.split('|');
      cur.latestStamp = latest;
      cur.lastName = name || null;
      cur.currency = currency || null;
    }
    out.set(key, cur);
  }
  for (const m of out.values()) {
    m.gross = Math.round(m.gross * 100) / 100;
    m.net = Math.round(m.net * 100) / 100;
  }
  return out;
}

/** SQL fragment for the `latest` column of {@link OrderPhoneRow} (alias `o`). */
export const LATEST_ORDER_SQL =
  "MAX(CONCAT(DATE_FORMAT(o.shopify_created_at,'%Y%m%d%H%i%s'),'|',COALESCE(o.order_name,''),'|',COALESCE(o.currency,'')))";
