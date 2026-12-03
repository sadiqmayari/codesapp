/**
 * Multi-number WhatsApp Calling (self-hosted Asterisk) — pure rules.
 *
 * Every WhatsApp number wired to the calling server gets three PJSIP Realtime
 * rows, keyed by its Meta phone_number_id (works for both `whatsapp_numbers`
 * rows and legacy company-level numbers):
 *   ps_auths     wa-in-<pnid>   realm=asterisk    inbound digest (Meta → us)
 *   ps_auths     wa-out-<pnid>  realm=wa.meta.vc  outbound digest (us → Meta)
 *   ps_endpoints wa-<pnid>      outbound trunk endpoint (from_user = number),
 *                               company_id + callerid = the routing record
 *
 * Inbound: Meta's first INVITE has no auth, so every number arrives on the ONE
 * IP-identified endpoint `meta`. Its realtime row lists every inbound auth;
 * Asterisk validates against the auth whose username matches the digest
 * username (= the business number digits). One auth object = one realm.
 */

export const digitsOnly = (s?: string | null) => (s ?? '').replace(/\D/g, '');

export const trunkIds = (phoneNumberId: string) => {
  const p = digitsOnly(phoneNumberId);
  return { authIn: `wa-in-${p}`, authOut: `wa-out-${p}`, endpoint: `wa-${p}` };
};

/** Legacy static/realtime auth (the first wired number) — always first. */
export const LEGACY_INBOUND_AUTH = 'meta-auth';

/**
 * The `auth` list for the shared inbound `meta` endpoint: the legacy auth
 * first, then every per-number inbound auth (deduped, sorted, stable).
 */
export function inboundAuthList(authIds: string[]): string {
  const rest = [...new Set(authIds.filter((a) => /^wa-in-\d+$/.test(a)))].sort();
  return [LEGACY_INBOUND_AUTH, ...rest].join(',');
}

/** "agent-<co>-<user>" → company id (null for static agents / junk). */
export function companyOfAgentEndpoint(ep?: string | null): number | null {
  const m = /^agent-(\d+)-(\d+)$/.exec((ep ?? '').trim());
  return m ? Number(m[1]) : null;
}

export interface WiredNumber {
  endpoint: string;
  callerid: string;
  isPrimary?: boolean;
}

/**
 * Pick the trunk an agent's outbound call leaves on: the company's primary
 * wired number, else the first. Returns the dialplan answer
 * "<endpoint>|+<digits>" or '' when the company has none.
 */
export function outboundAnswer(numbers: WiredNumber[]): string {
  const usable = numbers.filter((n) => n.endpoint && digitsOnly(n.callerid));
  if (!usable.length) return '';
  const pick = usable.find((n) => n.isPrimary) ?? usable[0];
  return `${pick.endpoint}|+${digitsOnly(pick.callerid)}`;
}

/** Same number? (last 10 digits — tolerant of +, country code and trunk 0). */
export function sameNumber(a?: string | null, b?: string | null): boolean {
  const x = digitsOnly(a);
  const y = digitsOnly(b);
  if (!x || !y) return false;
  return x.length >= 7 && y.length >= 7 && x.slice(-10) === y.slice(-10);
}

/** Tenant-local hours the re-sync runs at: 00:00 and 15:00. */
export const TRUNK_SYNC_HOURS = [0, 15];
const DEFAULT_TZ = 'Asia/Karachi';

/** "YYYY-MM-DD" + hour on a timezone's clock (bad/empty zone → default). */
export function clockParts(d: Date, tz?: string | null): { day: string; hour: number } {
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || DEFAULT_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    return clockParts(d, DEFAULT_TZ);
  }
  const parts = fmt.formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}
