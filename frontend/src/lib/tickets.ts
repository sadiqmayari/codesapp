import { api, apiFetch, postMultipart } from '@/lib/api';

export type TicketStatus =
  | 'open'
  | 'in_progress'
  | 'awaiting_customer'
  | 'resolved'
  | 'rejected';

export const TICKET_STATUSES: TicketStatus[] = [
  'open',
  'in_progress',
  'awaiting_customer',
  'resolved',
  'rejected',
];

export interface TicketEvent {
  id: number;
  ticket_id: number;
  kind: string;
  body: string | null;
  actor: 'ai' | 'agent' | 'customer';
  user_id: number | null;
  /** The event author's display name (resolved from user_id), when it's a user. */
  user_name?: string | null;
  created_at: string;
}

export interface TicketListItem {
  id: number;
  ticket_number: string;
  conversation_id: number;
  type: string;
  status: TicketStatus;
  linked_order_name: string | null;
  created_by: 'ai' | 'agent';
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  first_response_at?: string | null;
  contact: { id: number; name: string; phone: string } | null;
  assigned_user: { id: number; name: string } | null;
  assigned_user_id?: number | null;
  conversation?: { channel: string } | null;
  resolution_code?: string | null;
  reason_code?: string | null;
  priority?: string | null;
  description?: string | null;
}

export interface TicketDetail extends TicketListItem {
  description: string | null;
  resolution_note: string | null;
  resolution_code: string | null;
  reason_code: string | null;
  contact_id: number;
  assigned_user_id: number | null;
  events: TicketEvent[];
  /** createTicket only: true when the chat already had an open ticket. */
  reused?: boolean;
}

/** Structured outcome (what was done). Backend twin: tickets/ticket-rules.ts. */
export const RESOLUTION_CODES: { value: string; label: string }[] = [
  { value: 'replacement_shipped', label: 'Replacement shipped' },
  { value: 'reshipped_missing', label: 'Re-shipped missing item' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'reattempted', label: 'Reattempted delivery' },
  { value: 'resolved_info', label: 'Resolved (info/answer)' },
  { value: 'no_action', label: 'No action needed' },
  { value: 'rejected', label: 'Rejected claim' },
  { value: 'other', label: 'Other' },
];

/** Why the ticket happened. */
export const REASON_CODES: { value: string; label: string }[] = [
  { value: 'courier_mishandling', label: 'Courier mishandling' },
  { value: 'damaged_in_packing', label: 'Damaged in packing' },
  { value: 'wrong_item', label: 'Wrong item shipped' },
  { value: 'defective', label: 'Defective product' },
  { value: 'size_fit', label: 'Size / fit issue' },
  { value: 'changed_mind', label: 'Customer changed mind' },
  { value: 'address_issue', label: 'Address issue' },
  { value: 'other', label: 'Other' },
];

export function codeLabel(
  list: { value: string; label: string }[],
  code: string | null,
): string {
  return list.find((c) => c.value === code)?.label ?? '';
}

export interface TicketCounts {
  all: number;
  open_any: number;
  mine: number;
  unassigned: number;
  [status: string]: number;
}

export interface TicketPage {
  rows: TicketListItem[];
  total: number;
  page: number;
  limit: number;
  counts?: TicketCounts;
}

export interface TicketListParams {
  status?: string;
  type?: string;
  search?: string;
  sort?: 'overdue' | 'recent';
  page?: number;
  limit?: number;
  /** 'me' | 'none' | user id */
  assignee?: string;
  priority?: string;
  createdBy?: string;
}

const listParams = (p: TicketListParams) => ({
  status: p.status || undefined,
  type: p.type || undefined,
  search: p.search?.trim() || undefined,
  sort: p.sort,
  page: p.page,
  limit: p.limit,
  assignee: p.assignee || undefined,
  priority: p.priority || undefined,
  createdBy: p.createdBy || undefined,
});

/** Server-paginated + searchable ticket list (pool-model visibility for agents). */
export function listTickets(params: TicketListParams = {}, signal?: AbortSignal): Promise<TicketPage> {
  return apiFetch('/tickets', { params: listParams(params), signal });
}

export function getTicket(id: number): Promise<TicketDetail> {
  return apiFetch(`/tickets/${id}`);
}

export function getOpenTicketForConversation(
  conversationId: number,
): Promise<TicketListItem | null> {
  return apiFetch(`/tickets/conversation/${conversationId}`);
}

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

/** Agent-created (manual) ticket — always tied to a conversation. */
export function createTicket(body: {
  conversationId: number;
  type: string;
  description?: string;
  linkedOrderName?: string;
  assignedUserId?: number;
  priority?: 'normal' | 'high';
  /** false = don't send the ticket number to the customer. */
  notifyCustomer?: boolean;
  /** Inbound chat photo message ids to put on the ticket. */
  attachMessageIds?: number[];
}): Promise<TicketDetail> {
  return apiFetch('/tickets', { method: 'POST', body });
}

export interface TicketPatch {
  status?: TicketStatus;
  type?: string;
  description?: string;
  assignedUserId?: number | null;
  resolutionNote?: string;
  resolutionCode?: string;
  reasonCode?: string;
  priority?: 'normal' | 'high';
  linkedOrderName?: string;
}

export function updateTicket(id: number, body: TicketPatch): Promise<TicketDetail> {
  return apiFetch(`/tickets/${id}`, { method: 'PATCH', body });
}

export function addTicketNote(id: number, body: string): Promise<TicketDetail> {
  return apiFetch(`/tickets/${id}/events`, { method: 'POST', body: { body } });
}

export function bulkTickets(body: {
  ids: number[];
  action: 'assign' | 'status' | 'priority';
  value: number | string | null;
  resolutionCode?: string;
}): Promise<{ updated: number; failed: { id: number; reason: string }[]; skipped: number }> {
  return apiFetch('/tickets/bulk', { method: 'POST', body });
}

/** Download the filtered list as CSV (owner/admin). */
export async function downloadTicketsCsv(params: TicketListParams) {
  const res = await api.get('/tickets/export', { params: listParams(params), responseType: 'blob' });
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tickets-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ── Settings + SLA ─────────────────────────────────────────────────────────

export interface TicketSettings {
  ackEnabled: boolean;
  ackText: string;
  replacementText: string;
  resendText: string;
  slaHours: { normal: number; high: number };
  autoCloseDays: number;
}

export const DEFAULT_SLA = { normal: 48, high: 24 };

export function getTicketSettings(): Promise<TicketSettings> {
  return apiFetch('/tickets/settings');
}

export function saveTicketSettings(body: Partial<TicketSettings>): Promise<TicketSettings> {
  return apiFetch('/tickets/settings', { method: 'PATCH', body });
}

/** SLA hours for a ticket's priority. Backend twin: ticket-rules slaHoursFor. */
export function ticketSlaHours(priority: string | null | undefined, sla = DEFAULT_SLA): number {
  return priority === 'high' ? sla.high : sla.normal;
}

// ── Report ─────────────────────────────────────────────────────────────────

export interface TicketReport {
  from: string;
  to: string;
  total: number;
  open: number;
  byAi: number;
  breached: number;
  medianCloseMin: number | null;
  medianFirstResponseMin: number | null;
  byType: Record<string, number>;
  byReason: Record<string, number>;
  byOutcome: Record<string, number>;
  reasonOutcome: { reason: string; outcome: string; count: number }[];
  agents: { name: string; opened: number; closed: number; medianCloseMin: number | null }[];
}

export function getTicketReport(from?: string, to?: string): Promise<TicketReport> {
  return apiFetch('/tickets/report', { params: { from, to } });
}

/** Human label for a timeline event kind. */
export function eventLabel(kind: string): string {
  const map: Record<string, string> = {
    created: 'opened the ticket',
    note: 'added a note',
    customer_message: 'wrote in the chat',
    photo_received: 'sent a photo',
    photo_requested: 'asked for a photo',
    status_change: 'changed the status',
    assigned: 'changed the assignee',
    priority: 'changed the priority',
    type: 'changed the type',
    outcome: 'set the outcome',
    reason: 'set the reason',
    order_linked: 'linked an order',
    resolution_note: 'wrote the resolution',
    description: 'edited the issue',
    replacement_booked: 'booked a parcel',
    replacement_returned: 'parcel came back',
    ack_failed: 'message not delivered',
    auto_closed: 'closed automatically',
    handoff: 'handed to the team',
  };
  return map[kind] ?? kind.replace(/_/g, ' ');
}

/** Store order numbers like the backend does: "1042" → "#1042". */
export function normalizeOrderInput(raw: string): string {
  const v = raw.trim().replace(/\s+/g, '').replace(/^#+/, '');
  if (!v) return '';
  return /^\d+$/.test(v) ? `#${v}` : v;
}

/** "2d 4h" / "3h 5m" / "12m" between two instants (end defaults to now). */
export function durationLabel(fromIso: string, toIso?: string | null): { mins: number; label: string } {
  const from = new Date(fromIso).getTime();
  const to = toIso ? new Date(toIso).getTime() : Date.now();
  const mins = Math.max(0, Math.round((to - from) / 60000));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  return { mins, label: d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${mins % 60}m` : `${mins}m` };
}

const STATUS_LABEL: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  awaiting_customer: 'Awaiting customer',
  resolved: 'Resolved',
  rejected: 'Rejected',
};

export function ticketStatusLabel(s: string): string {
  return STATUS_LABEL[s as TicketStatus] ?? s;
}

export function ticketStatusColor(s: string): string {
  switch (s) {
    case 'open':
      return 'bg-amber-100 text-amber-800';
    case 'in_progress':
      return 'bg-blue-100 text-blue-800';
    case 'awaiting_customer':
      return 'bg-purple-100 text-purple-800';
    case 'resolved':
      return 'bg-green-100 text-green-800';
    case 'rejected':
      return 'bg-gray-200 text-gray-700';
    default:
      return 'bg-gray-100 text-gray-700';
  }
}

// ── Replacement shipments (PostEx/Trax etc., booked from a ticket) ──────────

export interface ReplacementCourierOption {
  courierType: string;
  label: string;
  /** Whether this courier serves the order's destination city. */
  serves: boolean;
}

export interface ReplacementRow {
  id: number;
  courierType: string;
  courierLabel: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  status: string;
  city: string | null;
  createdAt: string;
  /** Parcel reference, e.g. "#1042-R1". */
  reference?: string | null;
  bookedAt?: string | null;
  deliveredAt?: string | null;
  /** Set when the parcel (or the collected item) came back to the warehouse. */
  receivedAt?: string | null;
  /** From the booking event; null for parcels booked before Nov-2026. */
  kind?: 'exchange' | 'resend' | null;
  codAmount?: number | null;
  contents?: string | null;
  collect?: string | null;
}

export interface ReplacementLineItem {
  title: string;
  variantTitle: string | null;
  variantId: string | null;
  quantity: number;
  price: number | null;
  /** Product photo (Shopify), when known. */
  image?: string | null;
}

export interface ReplacementContext {
  ticket: {
    id: number;
    ticketNumber: string;
    type: string;
    linkedOrderName: string | null;
  };
  prefill: {
    name: string;
    phone: string;
    email: string;
    city: string;
    address1: string;
    address2: string;
    contents: string;
    orderTotal: number | null;
    currency: string | null;
  };
  /** The linked order's line items — pickers on both legs pre-fill from these. */
  orderLineItems: ReplacementLineItem[];
  couriers: ReplacementCourierOption[];
  /** Best courier for the destination city (tenant default first), if any. */
  suggested?: string | null;
  replacements: ReplacementRow[];
}

/** Pre-fill + courier options + already-booked replacements for a ticket. */
export function getReplacementContext(
  ticketId: number,
): Promise<ReplacementContext> {
  return apiFetch(`/shipments/replacement/context/${ticketId}`);
}

export interface CreateReplacementBody {
  ticketId: number;
  courierType: string;
  /** Why the parcel is going out — picks the courier order type.
   *  `exchange` (wrong/damaged) = deliver new + pick up old; `resend`
   *  (missing item) = a plain forward delivery. Defaults to exchange. */
  kind?: 'exchange' | 'resend';
  name: string;
  phone: string;
  city: string;
  address1: string;
  address2?: string;
  /** The item(s) being SENT to the customer (summary). */
  contents: string;
  /** Total units sent (Trax item_quantity). */
  sentQuantity?: number;
  /** Inventory: what is being sent, so stock moves out. */
  sentItems?: Array<{ variantId: string; quantity: number }>;
  codAmount: number;
  email?: string;
  // Item being TAKEN BACK (required for a Trax replacement).
  returnItemDescription?: string;
  returnItemQuantity?: number;
  /** Shopify variant of the returned item — lets the server auto-fetch its photo. */
  returnItemVariantId?: string | null;
  /** Optional manual photo of the item to be picked up (Trax Replacement_item_image). */
  returnImage?: File | null;
}

export interface BookedReplacement {
  id: number;
  courierType: string;
  courierLabel: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  status: string;
}

/** Book a replacement parcel for a ticket on the chosen courier. Sent as
 *  multipart so the (optional) return-item photo rides along for Trax. */
export function bookReplacementShipment(
  body: CreateReplacementBody,
): Promise<{ shipment: BookedReplacement }> {
  const fd = new FormData();
  fd.append('ticketId', String(body.ticketId));
  fd.append('courierType', body.courierType);
  if (body.kind) fd.append('kind', body.kind);
  fd.append('name', body.name);
  fd.append('phone', body.phone);
  fd.append('city', body.city);
  fd.append('address1', body.address1);
  if (body.address2) fd.append('address2', body.address2);
  fd.append('contents', body.contents);
  if (body.sentQuantity != null) fd.append('sentQuantity', String(body.sentQuantity));
  if (body.sentItems?.length) fd.append('sentItems', JSON.stringify(body.sentItems));
  fd.append('codAmount', String(body.codAmount));
  if (body.email) fd.append('email', body.email);
  if (body.returnItemDescription)
    fd.append('returnItemDescription', body.returnItemDescription);
  if (body.returnItemQuantity != null)
    fd.append('returnItemQuantity', String(body.returnItemQuantity));
  if (body.returnItemVariantId)
    fd.append('returnItemVariantId', body.returnItemVariantId);
  if (body.returnImage) fd.append('returnImage', body.returnImage);
  return postMultipart<{ shipment: BookedReplacement }>(
    '/shipments/replacement',
    fd,
  );
}

export function ticketTypeLabel(t: string): string {
  const map: Record<string, string> = {
    refund: 'Refund',
    return: 'Return',
    exchange: 'Exchange',
    damaged: 'Damaged',
    wrong_item: 'Wrong item',
    missing: 'Missing',
    complaint: 'Complaint',
    other: 'Other',
  };
  return map[t] ?? t;
}

/** One-line meaning per ticket type (New ticket form). */
export const TICKET_TYPE_HINT: Record<string, string> = {
  damaged: 'Arrived broken or stained',
  wrong_item: 'Different size, colour or product',
  missing: 'Item not in the parcel',
  exchange: 'Wants a different one',
  return: 'Sending it back',
  refund: 'Wants money back',
  complaint: 'Late, rude rider, other',
  other: 'Anything else',
};

/** Order of the type cards (keys 1–8). */
export const TICKET_TYPE_ORDER = ['damaged', 'wrong_item', 'missing', 'exchange', 'return', 'refund', 'complaint', 'other'] as const;

/** Fill {var} placeholders; a line that only held an empty var is dropped. Backend twin: ticket-rules fillTemplate. */
export function fillTicketTemplate(tpl: string, vars: Record<string, string | null | undefined>): string {
  return tpl
    .split(/\r?\n/)
    .map((line) => ({ had: line.trim() !== '', line: line.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '') }))
    .filter((l) => !(l.had && l.line.trim() === ''))
    .map((l) => l.line)
    .join(String.fromCharCode(10))
    .trim();
}
