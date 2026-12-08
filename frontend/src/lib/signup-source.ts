/**
 * First-touch signup attribution. The landing page (and /register itself)
 * call `captureSignupSource()` on load: UTM params, the referrer and the first
 * page are remembered for 30 days in this browser and sent with the signup
 * (stored on companies.signup_meta, shown to the super-admin).
 * First touch wins — a later visit never overwrites it.
 */
const KEY = 'ca_signup_src';
const TTL_MS = 30 * 86_400_000;

export interface SignupSource {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  referrer?: string;
  landingPage?: string;
  at: number;
}

function clip(v: string | null | undefined, n: number): string | undefined {
  const s = (v ?? '').trim();
  return s ? s.slice(0, n) : undefined;
}

export function captureSignupSource(): void {
  if (typeof window === 'undefined') return;
  captureAgencyRef();
  try {
    const existing = readSignupSource();
    if (existing) return;
    const q = new URLSearchParams(window.location.search);
    const ref = document.referrer && !document.referrer.startsWith(window.location.origin) ? document.referrer : '';
    const src: SignupSource = {
      utmSource: clip(q.get('utm_source'), 120),
      utmMedium: clip(q.get('utm_medium'), 120),
      utmCampaign: clip(q.get('utm_campaign'), 160),
      utmContent: clip(q.get('utm_content'), 160),
      utmTerm: clip(q.get('utm_term'), 160),
      referrer: clip(ref, 500),
      landingPage: clip(window.location.pathname + window.location.search, 500),
      at: Date.now(),
    };
    window.localStorage.setItem(KEY, JSON.stringify(src));
  } catch {
    /* storage blocked — attribution is best-effort */
  }
}

export function readSignupSource(): SignupSource | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as SignupSource;
    if (!v || typeof v.at !== 'number' || Date.now() - v.at > TTL_MS) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    return v;
  } catch {
    return null;
  }
}

// ── Agency partners: /register?agency=<code> (or any page with ?agency=). ──
// Kept apart from the UTM first-touch (an earlier UTM visit must not block it).
// First agency link wins for 30 days.
const AGENCY_KEY = 'ca_signup_agency';

export function captureAgencyRef(): void {
  if (typeof window === 'undefined') return;
  try {
    const code = (new URLSearchParams(window.location.search).get('agency') ?? '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 32);
    if (code.length < 4) return;
    const existing = readAgencyRef();
    if (existing) return;
    window.localStorage.setItem(AGENCY_KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    /* storage blocked */
  }
}

export function readAgencyRef(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(AGENCY_KEY);
    if (!raw) return undefined;
    const v = JSON.parse(raw) as { code?: string; at?: number };
    if (!v?.code || typeof v.at !== 'number' || Date.now() - v.at > TTL_MS) {
      window.localStorage.removeItem(AGENCY_KEY);
      return undefined;
    }
    return v.code;
  } catch {
    return undefined;
  }
}
