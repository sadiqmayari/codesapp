/**
 * Pure ticket rules — the ONE place for ticket vocabularies, order-number
 * normalisation, the agent pool rule, field-change timeline text, SLA maths and
 * the customer message templates. No Nest / Prisma imports (unit-tested in
 * ticket-rules.spec.ts, run with `npx jest -c jest.unit.config.js`).
 */

export const TICKET_TYPES = [
  'refund',
  'return',
  'exchange',
  'damaged',
  'wrong_item',
  'missing',
  'complaint',
  'other',
] as const;
export type TicketType = (typeof TICKET_TYPES)[number];

export const TICKET_STATUSES = [
  'open',
  'in_progress',
  'awaiting_customer',
  'resolved',
  'rejected',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** Statuses that count as still-open (a chat won't get a 2nd open ticket). */
export const OPEN_STATUSES: readonly string[] = ['open', 'in_progress', 'awaiting_customer'];
export const CLOSED_STATUSES: readonly string[] = ['resolved', 'rejected'];

export const isOpenStatus = (s: string | null | undefined) => !!s && OPEN_STATUSES.includes(s);
export const isClosedStatus = (s: string | null | undefined) => !!s && CLOSED_STATUSES.includes(s);

/** Structured outcome (what was done). Frontend twin: lib/tickets.ts. */
export const RESOLUTION_CODES: Record<string, string> = {
  replacement_shipped: 'Replacement shipped',
  reshipped_missing: 'Re-shipped missing item',
  refunded: 'Refunded',
  reattempted: 'Reattempted delivery',
  resolved_info: 'Resolved (info/answer)',
  no_action: 'No action needed',
  rejected: 'Rejected claim',
  other: 'Other',
};

/** Why the ticket happened. */
export const REASON_CODES: Record<string, string> = {
  courier_mishandling: 'Courier mishandling',
  damaged_in_packing: 'Damaged in packing',
  wrong_item: 'Wrong item shipped',
  defective: 'Defective product',
  size_fit: 'Size / fit issue',
  changed_mind: 'Customer changed mind',
  address_issue: 'Address issue',
  other: 'Other',
};

export const TYPE_LABELS: Record<string, string> = {
  refund: 'Refund',
  return: 'Return',
  exchange: 'Exchange',
  damaged: 'Damaged',
  wrong_item: 'Wrong item',
  missing: 'Missing',
  complaint: 'Complaint',
  other: 'Other',
};

const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  in_progress: 'In progress',
  awaiting_customer: 'Awaiting customer',
  resolved: 'Resolved',
  rejected: 'Rejected',
};
export const statusLabel = (s: string) => STATUS_LABELS[s] ?? s;

const TYPE_SYNONYMS: Record<string, TicketType> = {
  billing: 'refund',
  payment: 'refund',
  money_back: 'refund',
  replace: 'exchange',
  replacement: 'exchange',
  swap: 'exchange',
  broken: 'damaged',
  defective: 'damaged',
  wrong: 'wrong_item',
  wrongitem: 'wrong_item',
  incorrect: 'wrong_item',
  missing_item: 'missing',
  not_received: 'missing',
  lost: 'missing',
  late: 'complaint',
  delay: 'complaint',
  delayed: 'complaint',
};

/** Any creator's type (AI included) → a known type; unknown → 'other'. */
export function normalizeTicketType(raw: unknown): TicketType {
  const v = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if ((TICKET_TYPES as readonly string[]).includes(v)) return v as TicketType;
  return TYPE_SYNONYMS[v] ?? TYPE_SYNONYMS[v.replace(/_/g, '')] ?? 'other';
}

/**
 * Store an order reference consistently: trimmed, no inner spaces; a plain
 * number becomes `#1042` (Shopify's order_name form). Custom names (SL-1042,
 * Woo "1042" with a prefix) are kept as typed. Empty → null.
 */
export function normalizeOrderName(raw: unknown): string | null {
  let v = String(raw ?? '').trim().replace(/\s+/g, '');
  if (!v) return null;
  v = v.replace(/^#+/, '');
  if (!v) return null;
  if (/^\d+$/.test(v)) return `#${v}`;
  return v.length > 64 ? v.slice(0, 64) : v;
}

/** Every spelling the order mirror may hold for a reference (for lookups). */
export function orderNameVariants(raw: unknown): { names: string[]; number: string | null } {
  const n = normalizeOrderName(raw);
  if (!n) return { names: [], number: null };
  const bare = n.replace(/^#/, '');
  const names = [...new Set([n, bare, `#${bare}`])];
  const number = /^\d+$/.test(bare) ? bare : null;
  return { names, number };
}

/**
 * Pool rule for a non-privileged viewer (agents, fulfillment): a ticket
 * assigned to them, OR an UNASSIGNED ticket on a chat that is theirs or in the
 * pool. (Before: any ticket on a pool chat was visible, even one assigned to
 * another agent.) Chats that were deleted are hidden.
 */
export function agentTicketWhere(userId: number) {
  return {
    conversation: { deleted_at: null },
    OR: [
      { assigned_user_id: userId },
      {
        assigned_user_id: null,
        conversation: { OR: [{ assigned_user_id: userId }, { assigned_user_id: null }] },
      },
    ],
  };
}

type Snapshot = {
  status: string;
  assigned_user_id: number | null;
  priority: string | null;
  resolution_code: string | null;
  reason_code: string | null;
  linked_order_name: string | null;
  resolution_note: string | null;
  type: string;
  description: string | null;
};

/** One readable timeline line per changed field (status handled here too). */
export function changeEvents(
  before: Snapshot,
  after: Snapshot,
  names: Record<number, string>,
): { kind: string; body: string }[] {
  const out: { kind: string; body: string }[] = [];
  const who = (id: number | null) => (id == null ? 'Unassigned' : names[id] ?? 'a teammate');
  if (before.status !== after.status)
    out.push({ kind: 'status_change', body: `${statusLabel(before.status)} → ${statusLabel(after.status)}` });
  if (before.assigned_user_id !== after.assigned_user_id)
    out.push({
      kind: 'assigned',
      body: after.assigned_user_id == null ? 'Unassigned' : `Assigned to ${who(after.assigned_user_id)}`,
    });
  if ((before.priority ?? 'normal') !== (after.priority ?? 'normal'))
    out.push({ kind: 'priority', body: `Priority set to ${after.priority === 'high' ? 'High' : 'Normal'}` });
  if (before.type !== after.type)
    out.push({ kind: 'type', body: `Type changed to ${TYPE_LABELS[after.type] ?? after.type}` });
  if ((before.resolution_code ?? null) !== (after.resolution_code ?? null))
    out.push({
      kind: 'outcome',
      body: after.resolution_code ? `Outcome: ${RESOLUTION_CODES[after.resolution_code] ?? after.resolution_code}` : 'Outcome cleared',
    });
  if ((before.reason_code ?? null) !== (after.reason_code ?? null))
    out.push({
      kind: 'reason',
      body: after.reason_code ? `Reason: ${REASON_CODES[after.reason_code] ?? after.reason_code}` : 'Reason cleared',
    });
  if ((before.linked_order_name ?? null) !== (after.linked_order_name ?? null))
    out.push({
      kind: 'order_linked',
      body: after.linked_order_name ? `Linked order ${after.linked_order_name}` : 'Order unlinked',
    });
  if ((before.resolution_note ?? '') !== (after.resolution_note ?? '') && after.resolution_note)
    out.push({ kind: 'resolution_note', body: after.resolution_note });
  if ((before.description ?? '') !== (after.description ?? '') && after.description)
    out.push({ kind: 'description', body: 'Issue description updated' });
  return out;
}

// ── Settings (companies.ticket_settings JSON) ──────────────────────────────

export interface TicketSettings {
  /** Send the customer their ticket number when a ticket opens. */
  ackEnabled: boolean;
  ackText: string;
  /** Replacement (swap: deliver new + collect old). */
  replacementText: string;
  /** Re-ship of a missing item (plain delivery). */
  resendText: string;
  /** Hours a ticket may stay open before it counts as overdue. */
  slaHours: { normal: number; high: number };
  /** Close `awaiting_customer` tickets after N days of silence (0 = never). */
  autoCloseDays: number;
}

const URDU_DEFAULTS = {
  ackText:
    '✅ Aap ki shikayat darj kar li gayi hai. Ticket number: {ticket_number}. Hamari support team jald aap se raabta karegi. Shukria!',
  replacementText:
    '📦 Aap ka replacement parcel book kar diya gaya hai.\nCourier: {courier}\nTracking #: {tracking}\n{tracking_url}\nPurana item rider ko de dijiye. Shukria!',
  resendText:
    '📦 Aap ka reh gaya item bhej diya gaya hai.\nCourier: {courier}\nTracking #: {tracking}\n{tracking_url}\nShukria!',
};
const ENGLISH_DEFAULTS = {
  ackText:
    '✅ We have registered your complaint. Your ticket number is {ticket_number}. Our support team will get back to you shortly. Thank you!',
  replacementText:
    '📦 Your replacement is booked.\nCourier: {courier}\nTracking #: {tracking}\n{tracking_url}\nPlease hand the old item to the rider. Thank you!',
  resendText:
    '📦 Your missing item is on its way.\nCourier: {courier}\nTracking #: {tracking}\n{tracking_url}\nThank you!',
};

const clampInt = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const text = (v: unknown, dflt: string) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s.slice(0, 1000) : dflt;
};

/** The ONE reader of companies.ticket_settings (partial / null / junk safe). */
export function resolveTicketSettings(raw: unknown, countryCode?: string | null): TicketSettings {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const d = String(countryCode ?? '').replace(/\D/g, '') === '92' || /^pk$/i.test(String(countryCode ?? ''))
    ? URDU_DEFAULTS
    : ENGLISH_DEFAULTS;
  const sla = (o.slaHours && typeof o.slaHours === 'object' ? o.slaHours : {}) as Record<string, unknown>;
  return {
    ackEnabled: o.ackEnabled === undefined ? true : !!o.ackEnabled,
    ackText: text(o.ackText, d.ackText),
    replacementText: text(o.replacementText, d.replacementText),
    resendText: text(o.resendText, d.resendText),
    slaHours: {
      normal: clampInt(sla.normal, 1, 24 * 30, 48),
      high: clampInt(sla.high, 1, 24 * 30, 24),
    },
    autoCloseDays: clampInt(o.autoCloseDays, 0, 90, 0),
  };
}

/** Fill `{var}` placeholders; empty lines left by a missing var are dropped. */
export function fillTemplate(tpl: string, vars: Record<string, string | null | undefined>): string {
  return tpl
    .split('\n')
    .map((line) => ({ had: line.trim() !== '', line: line.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '') }))
    // A line that only held a var that came out empty disappears; blank lines
    // the tenant wrote on purpose stay.
    .filter((l) => !(l.had && l.line.trim() === ''))
    .map((l) => l.line)
    .join('\n')
    .trim();
}

/** SLA hours for a ticket's priority. */
export function slaHoursFor(priority: string | null | undefined, s: TicketSettings['slaHours']): number {
  return priority === 'high' ? s.high : s.normal;
}

/** Is an open ticket past its SLA at `now`? */
export function isOverdue(
  t: { status: string; priority: string | null; created_at: Date | string },
  s: TicketSettings['slaHours'],
  now = Date.now(),
): boolean {
  if (!isOpenStatus(t.status)) return false;
  return now - new Date(t.created_at).getTime() >= slaHoursFor(t.priority, s) * 3600_000;
}
