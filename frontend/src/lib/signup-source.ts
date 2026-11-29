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
