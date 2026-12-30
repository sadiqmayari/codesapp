/**
 * Agency partners — the ONE rules file (pure, unit-tested in agency-math.spec.ts).
 *
 * - commission amount + totals per currency
 * - what an agency "Open workspace" session may NOT change
 * - ref-code / slug normalisation
 */

/** Commission on one paid invoice, rounded to 2 dp. 0 when amount or pct ≤ 0. */
export function commissionAmount(invoiceAmount: number, pct: number): number {
  const a = Number(invoiceAmount);
  const p = Number(pct);
  if (!Number.isFinite(a) || !Number.isFinite(p) || a <= 0 || p <= 0) return 0;
  return Math.round(a * Math.min(p, 100)) / 100;
}

/** Clamp a commission % to 0..100 with 2 dp; null for junk. */
export function cleanPct(v: unknown): number | null {
  const n = Number(v);
  if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return null;
  return Math.round(Math.max(0, Math.min(100, n)) * 100) / 100;
}

export interface CommissionLike {
  currency: string;
  amount: number;
  status: string;
}

export interface CurrencyTotals {
  earned: number; // owed, not paid yet
  paid: number;
  total: number; // earned + paid (void excluded)
}

/** Totals per currency. `void` rows never count. */
export function totalsByCurrency(rows: CommissionLike[]): Record<string, CurrencyTotals> {
  const out: Record<string, CurrencyTotals> = {};
  for (const r of rows) {
    if (r.status === 'void') continue;
    const c = (r.currency || 'PKR').toUpperCase();
    const t = (out[c] ??= { earned: 0, paid: 0, total: 0 });
    const amt = Number(r.amount) || 0;
    if (r.status === 'paid') t.paid += amt;
    else t.earned += amt;
    t.total += amt;
  }
  for (const t of Object.values(out)) {
    t.earned = Math.round(t.earned * 100) / 100;
    t.paid = Math.round(t.paid * 100) / 100;
    t.total = Math.round(t.total * 100) / 100;
  }
  return out;
}

/**
 * An invoice earns commission only when it is paid, has a positive amount and
 * the client was linked to the agency before it was paid.
 */
export function earnsCommission(inv: {
  status: string;
  amount: number;
  paidAt: Date | null;
  linkedAt: Date | null;
}): boolean {
  if (inv.status !== 'paid' || !(Number(inv.amount) > 0)) return false;
  if (!inv.linkedAt) return false;
  const paid = inv.paidAt ?? new Date();
  return paid.getTime() >= inv.linkedAt.getTime();
}

const WRITE_BLOCKED_PREFIXES = [
  '/api/billing', // plan, invoices, plan requests
  '/api/team', // people + roles (but not /api/team-chat — handled below)
  '/api/settings/whatsapp', // Meta token / numbers
  '/api/settings/shopify', // store credentials
  '/api/settings/meta-social', // Facebook/Instagram token
  '/api/settings/invoice-import',
  '/api/settings/api-keys', // Sending API secrets
  '/api/settings/agency', // the client's own switch for agency access
  '/api/onboarding', // WhatsApp token wizard
  '/api/auth', // owner's password / profile / 2FA / company settings
  '/api/growth/accounts', // ad-account tokens
  '/api/growth/google/oauth',
  '/api/growth/tiktok/oauth',
  '/api/growth/youtube',
  '/api/content/oauth',
  '/api/attendance', // never punch in as the owner
];

const READ = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Reason text when an agency "Open workspace" session may not make this
 * request, else null. Reads are always allowed; writes to billing, the team,
 * the owner's own account and stored credentials are refused.
 */
export function agencySessionBlock(method: string, rawPath: string): string | null {
  if (READ.has(String(method).toUpperCase())) return null;
  const path = String(rawPath || '').split('?')[0].toLowerCase();
  if (path === '/api/auth/logout') return null;
  if (path.startsWith('/api/team-chat')) return 'Team chat is for the workspace’s own staff.';
  // Courier credentials: PUT /api/settings/couriers/<courier> (routing + city mappings stay open).
  if (/^\/api\/settings\/couriers\/[a-z_]+$/.test(path) && String(method).toUpperCase() === 'PUT') {
    return 'Courier credentials can only be changed by the workspace owner.';
  }
  for (const p of WRITE_BLOCKED_PREFIXES) {
    if (path === p || path.startsWith(p + '/')) {
      return 'Agency sessions can’t change billing, the team, the owner’s account or saved credentials.';
    }
  }
  return null;
}

/** Permissions an agency session never gets, whatever the owner has. */
export const AGENCY_SESSION_REMOVED_PERMS = ['billing.manage', 'team.manage'] as const;

/** Referral code: A–Z 0–9, 4–32 chars, upper-case. null when invalid. */
export function normalizeRefCode(v: unknown): string | null {
  const s = String(v ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length >= 4 && s.length <= 32 ? s : null;
}

/** URL slug from a name: lower-case, dashes, ≤ 64 chars. */
export function slugify(name: string): string {
  const s = String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return s || 'agency';
}

export interface PartnerApplication {
  agencyName: string;
  name: string;
  email: string;
  phone: string;
  password: string;
  website: string | null;
  city: string | null;
  expectedClients: string | null;
  message: string | null;
}

export const EXPECTED_CLIENTS = ['1-5', '6-20', '21-50', '50+'] as const;

/**
 * Validate a public "become a partner" application. Returns the cleaned
 * fields or a list of problems (shown to the applicant).
 */
export function validateApplication(raw: Record<string, unknown>): { ok: true; value: PartnerApplication } | { ok: false; problems: string[] } {
  const str = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
  const problems: string[] = [];
  const agencyName = str(raw.agencyName, 191);
  const name = str(raw.name, 191);
  const email = str(raw.email, 191).toLowerCase();
  const phone = str(raw.phone, 32);
  const password = String(raw.password ?? '');
  let website: string | null = str(raw.website, 300) || null;
  if (agencyName.length < 2) problems.push('Enter your agency name');
  if (name.length < 2) problems.push('Enter your name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push('Enter a valid email');
  if (phone.replace(/\D/g, '').length < 7) problems.push('Enter a phone or WhatsApp number');
  if (password.length < 8 || password.length > 128) problems.push('Password needs 8–128 characters');
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  if (website && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(website)) problems.push('Website doesn’t look right');
  const ec = str(raw.expectedClients, 8);
  const expectedClients = (EXPECTED_CLIENTS as readonly string[]).includes(ec) ? ec : null;
  if (problems.length) return { ok: false, problems };
  return {
    ok: true,
    value: {
      agencyName,
      name,
      email,
      phone,
      password,
      website,
      city: str(raw.city, 120) || null,
      expectedClients,
      message: str(raw.message, 2000) || null,
    },
  };
}
