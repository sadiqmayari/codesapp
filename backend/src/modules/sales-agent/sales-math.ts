import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Pure rules for the Sales autopilot (super-admin). Unit-tested in
 * sales-math.spec.ts — the ONE place lead signals, the fit score, domain
 * filtering, follow-up timing and the unsubscribe token are defined.
 */

export const LEAD_STAGES = [
  'new', // found, not yet checked
  'enriched', // site checked, scored
  'drafted', // first message written, waiting for approval
  'contacted', // first message sent
  'replied',
  'demo',
  'signed_up',
  'won',
  'lost',
  'unsubscribed',
  'skipped', // below threshold / no contact / skipped by operator
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

/** Stages where no automatic message may go out. */
export const STOP_STAGES: LeadStage[] = ['replied', 'demo', 'signed_up', 'won', 'lost', 'unsubscribed', 'skipped'];

export const COURIERS = ['TCS', 'Leopards', 'PostEx', 'Trax', 'M&P', 'Rocket', 'RapidX', 'BlueEX', 'Call Courier', 'Swyft'];
/** Couriers CodesApp books natively (score bonus). */
export const SUPPORTED_COURIERS = ['TCS', 'Leopards', 'PostEx', 'Trax', 'M&P', 'Rocket', 'RapidX'];

/** Marketplaces, social sites, news, agencies — never leads. */
const EXCLUDED_HOSTS = [
  'daraz.pk', 'markaz.app', 'olx.com.pk', 'facebook.com', 'instagram.com', 'tiktok.com', 'youtube.com',
  'pinterest.com', 'wikipedia.org', 'linkedin.com', 'twitter.com', 'x.com', 'reddit.com', 'quora.com',
  'shopify.com', 'myshopify.com', 'amazon.com', 'aliexpress.com', 'alibaba.com', 'google.com',
  'dawn.com', 'tribune.com.pk', 'brandsynario.com', 'propakistani.pk', 'medium.com', 'blogspot.com',
  'wordpress.com', 'sites.google.com', 'github.io', 'pages.dev', 'vercel.app', 'netlify.app',
  'priceoye.pk', 'telemart.pk', 'homeshopping.pk', 'shophive.com', 'ishopping.pk', 'yayvo.com',
  'codentra.pk', 'avada.io', 'gempages.net', 'ecomposer.io', 'hashnode.com', 'dev.to', 'slideshare.net',
];

/** Normalise a URL or host to a bare registrable-ish host ("www." dropped). */
export function hostOf(raw: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const h = u.hostname.toLowerCase().replace(/^www\./, '');
    return h.includes('.') ? h : null;
  } catch {
    return null;
  }
}

export function isExcludedHost(host: string): boolean {
  return EXCLUDED_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
}

export interface SiteSignals {
  platform: 'shopify' | 'woocommerce' | 'other';
  shopifyHandle: string | null;
  emails: string[];
  whatsapp: string[]; // international digits, no +
  instagram: string | null;
  couriers: string[];
  cod: boolean;
  pakistan: boolean;
  title: string | null;
}

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const BAD_EMAIL = /(sentry|example\.|wixpress|shopify|@2x|@3x|\.png|\.jpe?g|\.webp|\.gif|\.svg|domain\.com|email\.com|yourname|u003e)/i;

/** WhatsApp numbers from wa.me / api.whatsapp links, normalised to 92… digits. */
export function extractWhatsapp(html: string): string[] {
  const out = new Set<string>();
  const re = /(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=|whatsapp\.com\/send\?phone=)\+?(\d[\d\s-]{8,16})/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    let d = m[1].replace(/\D/g, '');
    if (d.startsWith('0')) d = `92${d.slice(1)}`;
    if (d.length >= 11 && d.length <= 13) out.add(d);
  }
  return [...out].slice(0, 3);
}

export function extractSignals(html: string, url: string): SiteSignals {
  const h = html.slice(0, 1_500_000);
  const lower = h.toLowerCase();
  const shopify = /cdn\.shopify\.com|shopify\.theme|window\.shopify/i.test(h);
  const woo = /woocommerce|wp-content\/plugins\/woocommerce/i.test(h);
  const handle = (h.match(/Shopify\.shop\s*=\s*"([a-z0-9-]+\.myshopify\.com)"/i) || [])[1] ?? null;
  const emails = [...new Set((h.match(EMAIL_RE) || []).map((e) => e.toLowerCase()))]
    .filter((e) => !BAD_EMAIL.test(e))
    .slice(0, 4);
  const ig = (h.match(/instagram\.com\/([a-z0-9._]{2,30})/i) || [])[1];
  const instagram = ig && !/^(p|reel|explore|accounts|stories)$/i.test(ig) ? ig : null;
  const text = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
  const couriers = COURIERS.filter((c) => new RegExp(`\\b${c.replace('&', '&(amp;)?')}\\b`, 'i').test(text));
  const cod = /cash on delivery|\bcod\b/i.test(text);
  const host = hostOf(url) ?? '';
  const pakistan =
    host.endsWith('.pk') ||
    /pakistan|lahore|karachi|islamabad|rawalpindi|faisalabad|\bpkr\b|rs\.?\s?\d/i.test(text) ||
    /\+?92\s?3\d{2}/.test(lower);
  const title = (h.match(/<title[^>]*>([^<]{1,160})<\/title>/i) || [])[1]?.trim() ?? null;
  return {
    platform: shopify ? 'shopify' : woo ? 'woocommerce' : 'other',
    shopifyHandle: handle,
    emails,
    whatsapp: extractWhatsapp(h),
    instagram,
    couriers,
    cod,
    pakistan,
    title,
  };
}

export interface ScoreInput extends SiteSignals {
  productCount: number | null;
}

/**
 * Fit score 0–5. 0 = not a lead (not Pakistani, not a store, or no way to
 * reach them). Drafts are written only at or above the configured minimum.
 */
export function scoreLead(s: ScoreInput): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  if (!s.pakistan) return { score: 0, reasons: ['Not a Pakistani store'] };
  if (s.platform === 'other') return { score: 0, reasons: ['Not Shopify or WooCommerce'] };
  if (!s.emails.length && !s.whatsapp.length) return { score: 0, reasons: ['No public email or WhatsApp'] };
  let pts = 1;
  reasons.push(s.platform === 'shopify' ? 'Shopify store' : 'WooCommerce store');
  if (s.cod) { pts += 1; reasons.push('Cash on delivery'); }
  if (s.whatsapp.length) { pts += 1; reasons.push('Sells over WhatsApp'); }
  if (s.couriers.some((c) => SUPPORTED_COURIERS.includes(c))) {
    pts += 1;
    reasons.push(`Uses ${s.couriers.filter((c) => SUPPORTED_COURIERS.includes(c)).join(', ')}`);
  }
  const n = s.productCount ?? 0;
  if (n >= 50) { pts += 1; reasons.push(`${n >= 2000 ? '2,000+' : n} products`); }
  else if (s.productCount != null && n < 10) { pts -= 1; reasons.push('Very small catalogue'); }
  return { score: Math.max(1, Math.min(5, pts)), reasons };
}

/** Days after the first message for follow-up N (1-based). null = no more. */
export function followupDue(step: number, sentAt: Date, days: number[], now = new Date()): boolean {
  const d = days[step - 1];
  if (d == null) return false;
  return now.getTime() - sentAt.getTime() >= d * 86_400_000;
}

/** Signed, non-expiring unsubscribe token for a lead email. */
export function unsubToken(secret: string, email: string): string {
  const e = email.trim().toLowerCase();
  const sig = createHmac('sha256', secret).update(`unsub:${e}`).digest('base64url').slice(0, 32);
  return `${Buffer.from(e).toString('base64url')}.${sig}`;
}

export function verifyUnsubToken(secret: string, token: string): string | null {
  const [b, sig] = String(token || '').split('.');
  if (!b || !sig) return null;
  let email: string;
  try {
    email = Buffer.from(b, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  const want = unsubToken(secret, email).split('.')[1];
  const a = Buffer.from(sig);
  const w = Buffer.from(want);
  return a.length === w.length && timingSafeEqual(a, w) ? email : null;
}

/** Plain text → minimal safe HTML for an outreach email. */
export function textToHtml(text: string): string {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  return esc(text)
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${p.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/** Click-to-send WhatsApp link (the operator taps send on their own phone). */
export function waLink(number: string, text: string): string {
  return `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}
