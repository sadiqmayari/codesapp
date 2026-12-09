/**
 * GPS check-in rules (pure, unit-tested in geo-fence.spec.ts).
 *
 * A tenant saves office "sites" (a point + a radius in metres). A member with
 * `users.attendance_require_location` may check in only when the browser's GPS
 * fix puts them inside one of those circles — OR when they are on an office
 * WiFi network (if the WiFi lock is set up too: either one is enough).
 */

export interface OfficeSite {
  /** Stable id (members are tied to sites by id, so renames are safe). */
  id: string;
  label: string;
  lat: number;
  lng: number;
  radiusM: number;
}

export interface GpsFix {
  lat: number;
  lng: number;
  /** Browser-reported accuracy radius in metres. */
  accuracy: number;
}

export const DEFAULT_SITE_RADIUS_M = 100;
export const MIN_SITE_RADIUS_M = 25;
export const MAX_SITE_RADIUS_M = 2000;
export const MAX_SITES = 10;
/** A weak fix is forgiven up to this many metres, never more. */
export const ACCURACY_SLACK_CAP_M = 100;
/** Fixes vaguer than this are refused outright ("GPS too weak"). */
export const MAX_ACCEPTED_ACCURACY_M = 500;

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  const a = num(lat);
  const b = num(lng);
  return a != null && b != null && a >= -90 && a <= 90 && b >= -180 && b <= 180 && !(a === 0 && b === 0);
}

export function clampRadius(v: unknown): number {
  const n = num(v);
  if (n == null) return DEFAULT_SITE_RADIUS_M;
  return Math.min(MAX_SITE_RADIUS_M, Math.max(MIN_SITE_RADIUS_M, Math.round(n)));
}

/**
 * The ONE reader of `companies.attendance_office_sites`. Drops invalid entries,
 * clamps the radius, trims labels, caps the list. Accepts the JSON value or a
 * JSON string.
 */
export function parseOfficeSites(raw: unknown): OfficeSite[] {
  let v = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(v)) return [];
  const out: OfficeSite[] = [];
  for (const e of v) {
    if (!e || typeof e !== 'object') continue;
    const o = e as Record<string, unknown>;
    if (!isValidLatLng(o.lat, o.lng)) continue;
    const label = String(o.label ?? '').trim().slice(0, 40) || `Site ${out.length + 1}`;
    const rawId = typeof o.id === 'string' ? o.id.trim() : '';
    let id = SITE_ID_RE.test(rawId) ? rawId : legacySiteId(o);
    while (out.some((x) => x.id === id)) id = `${id.slice(0, 20)}x`;
    out.push({
      id,
      label,
      lat: round6(num(o.lat)!),
      lng: round6(num(o.lng)!),
      radiusM: clampRadius(o.radiusM),
    });
    if (out.length >= MAX_SITES) break;
  }
  return out;
}

const SITE_ID_RE = /^[a-z0-9-]{4,24}$/;

/** Deterministic id for a site saved before ids existed (from its coordinates). */
function legacySiteId(o: Record<string, unknown>): string {
  const a = Math.round((num(o.lat) ?? 0) * 1e5);
  const b = Math.round((num(o.lng) ?? 0) * 1e5);
  return `s${Math.abs(a).toString(36)}${Math.abs(b).toString(36)}`.slice(0, 24);
}

/** A fresh random site id. */
export function newSiteId(): string {
  return `s${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

/** The ONE reader of `users.attendance_site_ids` (string ids, max 10). */
export function parseSiteIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((x): x is string => typeof x === 'string' && SITE_ID_RE.test(x)))].slice(0, MAX_SITES);
}

/**
 * The sites a member may check in at. No assignment = every site. An
 * assignment whose sites were all deleted also falls back to every site
 * (never lock someone out because an office was removed).
 */
export function sitesForMember(sites: OfficeSite[], siteIds: unknown): OfficeSite[] {
  const ids = parseSiteIds(siteIds);
  if (!ids.length) return sites;
  const mine = sites.filter((s) => ids.includes(s.id));
  return mine.length ? mine : sites;
}

/** Returns the bad entry's index when any site is invalid (for a 400), else -1. */
export function firstInvalidSite(raw: Array<{ lat: unknown; lng: unknown }>): number {
  return raw.findIndex((s) => !isValidLatLng(s.lat, s.lng));
}

export function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/** Great-circle distance in metres. */
export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface SiteMatch {
  site: OfficeSite;
  distanceM: number;
  inside: boolean;
}

/** Nearest site to the fix; `inside` forgives the fix's accuracy up to 100 m. */
export function matchSite(fix: GpsFix, sites: OfficeSite[]): SiteMatch | null {
  let best: SiteMatch | null = null;
  const slack = Math.min(Math.max(0, fix.accuracy || 0), ACCURACY_SLACK_CAP_M);
  for (const site of sites) {
    const distanceM = Math.round(haversineM(fix, site));
    const inside = distanceM - slack <= site.radiusM;
    // Prefer a site we're inside; then the closest.
    if (
      !best ||
      (inside && !best.inside) ||
      (inside === best.inside && distanceM - site.radiusM < best.distanceM - best.site.radiusM)
    ) {
      best = { site, distanceM, inside };
    }
  }
  return best;
}

export type PlaceCode = 'LOCATION_REQUIRED' | 'GPS_WEAK' | 'OUTSIDE_OFFICE' | 'OFFICE_WIFI';

export interface PlaceDecision {
  ok: boolean;
  via: 'gps' | 'wifi' | null;
  code?: PlaceCode;
  message?: string;
  match: SiteMatch | null;
}

const fmtM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

/**
 * Check-in place rule. requireWifi / requireGps are the member's locks (only
 * counted when the company has networks / sites set). Either lock passing is
 * enough. With no lock the check-in always passes (a fix, if sent, is still
 * matched for the record).
 */
export function locationDecision(input: {
  requireWifi: boolean;
  requireGps: boolean;
  wifiMatch: string | null;
  ip?: string;
  networkNames?: string[];
  fix: GpsFix | null;
  sites: OfficeSite[];
}): PlaceDecision {
  const { requireWifi, requireGps, wifiMatch, fix, sites } = input;
  const usableFix = fix && fix.accuracy <= MAX_ACCEPTED_ACCURACY_M ? fix : null;
  const match = usableFix && sites.length ? matchSite(usableFix, sites) : null;

  if (!requireWifi && !requireGps) return { ok: true, via: match?.inside ? 'gps' : null, match };
  if (requireWifi && wifiMatch) return { ok: true, via: 'wifi', match };
  if (requireGps && match?.inside) return { ok: true, via: 'gps', match };

  const orWifi = requireWifi ? ' or connect to office WiFi' : '';
  if (requireGps) {
    if (!fix) {
      return {
        ok: false,
        via: null,
        code: 'LOCATION_REQUIRED',
        message: `Check-in needs your location. Allow location for this site${orWifi}.`,
        match,
      };
    }
    if (!usableFix) {
      return {
        ok: false,
        via: null,
        code: 'GPS_WEAK',
        message: `Your GPS signal is too weak (±${Math.round(fix.accuracy)} m). Move near a window and try again${orWifi}.`,
        match,
      };
    }
    const m = match!;
    return {
      ok: false,
      via: null,
      code: 'OUTSIDE_OFFICE',
      message: `You are ${fmtM(m.distanceM)} from ${m.site.label}. Check-in is allowed within ${m.site.radiusM} m${orWifi}.`,
      match,
    };
  }
  const names = (input.networkNames ?? []).join(', ');
  return {
    ok: false,
    via: null,
    code: 'OFFICE_WIFI',
    message: `Check-in only from office WiFi. You're on ${input.ip || 'an unknown network'}, not one of: ${names}.`,
    match,
  };
}

// ── Open Location Code (plus code) ──────────────────────────────────────────
const OLC_ALPHABET = '23456789CFGHJMPQRVWX';

/**
 * Full 11-digit plus code ("7JQ3W3RC+RFP"), ~3 m precision. Google shows the
 * short form (last 7 + "+") next to a nearby city — see shortPlusCode.
 */
export function plusCode(lat: number, lng: number): string {
  const la = Math.min(90, Math.max(-90, lat));
  let lo = ((((lng + 180) % 360) + 360) % 360) - 180;
  if (lo === 180) lo = -180;
  // 10 pair digits (res 1/8000°) + 1 grid digit (rows 5 × cols 4).
  let latInt = Math.floor((la + 90) * 8000 * 5 + 1e-7);
  let lngInt = Math.floor((lo + 180) * 8000 * 4 + 1e-7);
  if (latInt >= 180 * 8000 * 5) latInt = 180 * 8000 * 5 - 1;
  const grid = OLC_ALPHABET[(latInt % 5) * 4 + (lngInt % 4)];
  latInt = Math.floor(latInt / 5);
  lngInt = Math.floor(lngInt / 4);
  let pairs = '';
  for (let i = 0; i < 5; i++) {
    pairs = OLC_ALPHABET[latInt % 20] + OLC_ALPHABET[lngInt % 20] + pairs;
    latInt = Math.floor(latInt / 20);
    lngInt = Math.floor(lngInt / 20);
  }
  return `${pairs.slice(0, 8)}+${pairs.slice(8)}${grid}`;
}

/** "7JQ3W3RC+RFP" → "W3RC+RFP" (meant to be shown next to a city name). */
export function shortPlusCode(full: string): string {
  return full.length > 4 ? full.slice(4) : full;
}
