'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  MessageSquare,
  Truck,
  Package,
  Printer,
  Clock,
  Plus,
  Bot,
  ExternalLink,
  PackageCheck,
  RotateCcw,
  Undo2,
  Pencil,
  ImageIcon,
} from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/toast';
import { useAuth } from '@/context/auth-context';
import { useSocket } from '@/context/socket-context';
import { fmtDate, fmtDateTime, cn } from '@/lib/utils';
import { ApiError, apiFetch } from '@/lib/api';
import { generateLabels, sendShipperAdvice } from '@/lib/couriers';
import type { TeamMember } from '@/lib/crm-types';
import {
  getContactOrders,
  orderDisplayStatus,
  orderStatusTone,
  orderIsDelivered,
  orderIsFailed,
  type ContactOrder,
} from '@/lib/contact-orders';
import { ReplacementShipmentModal } from '@/components/tickets/replacement-shipment-modal';
import {
  addTicketNote,
  durationLabel,
  eventLabel,
  getTicket,
  getReplacementContext,
  ticketSlaHours,
  ticketStatusColor,
  ticketStatusLabel,
  ticketTypeLabel,
  DEFAULT_SLA,
  TICKET_STATUSES,
  TICKET_TYPES,
  RESOLUTION_CODES,
  REASON_CODES,
  TicketDetail,
  TicketStatus,
  type ReplacementContext,
  type TicketPatch,
  updateTicket,
} from '@/lib/tickets';

/** Courier journey as four steps, with the current one and any failure marked. */
function parcelSteps(o: ContactOrder): { label: string; state: 'done' | 'cur' | 'todo' | 'bad' }[] {
  const base = ['Booked', 'In transit', 'Out for delivery', 'Delivered'];
  if (o.cancelled) return base.map((label) => ({ label, state: 'todo' as const }));
  if (orderIsDelivered(o)) return base.map((label) => ({ label, state: 'done' as const }));
  const s = (o.shipmentStatus || o.fulfillmentStatus || '').toLowerCase();
  if (orderIsFailed(o)) {
    return [
      { label: 'Booked', state: 'done' },
      { label: 'In transit', state: 'done' },
      { label: 'Attempted', state: 'done' },
      { label: /return/.test(s) ? 'Returned' : 'Failed', state: 'bad' },
    ];
  }
  let idx = 0;
  if (/out for|attempt/.test(s)) idx = 2;
  else if (/transit|pick|dispatch/.test(s)) idx = 1;
  else if (s) idx = 1;
  return base.map((label, i) => ({ label, state: i < idx ? 'done' : i === idx ? 'cur' : 'todo' }));
}

const money = (a: number | null, c: string | null) =>
  a == null ? null : `${c ? c + ' ' : ''}${a.toLocaleString()}`;

const CLOSED = ['resolved', 'rejected'];
const OPEN = ['open', 'in_progress', 'awaiting_customer'];
const sameOrder = (a?: string | null, b?: string | null) =>
  !!a && !!b && a.replace(/^#/, '') === b.replace(/^#/, '');

interface ChatMsg {
  id: number;
  direction: 'inbound' | 'outbound';
  message_type: string;
  content: string | null;
  media_url: string | null;
  timestamp: string;
}

/** "[photo] /storage/…" lines written by the inbound hook → image + text. */
function EventBody({ body }: { body: string }) {
  const m = body.match(/\[photo\]\s*(\/storage\/\S+)/);
  const text = body.replace(/\[photo\]\s*\S*/, '').trim();
  return (
    <div className="mt-0.5 text-sm text-ink">
      {text && <div className="whitespace-pre-wrap break-words">{text}</div>}
      {m && (
        <a href={m[1]} target="_blank" rel="noopener noreferrer" className="mt-1 block w-32">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={m[1]} alt="Photo from the customer" className="h-20 w-32 rounded-lg border border-line object-cover" />
        </a>
      )}
    </div>
  );
}

/**
 * Ticket resolution cockpit — used by the Tickets page AND the inbox thread's
 * ticket chip. Left: the order & parcel, recent chat, actions (incl. replacement
 * / re-ship parcels), outcome, status / assignee / priority / type. Right: the
 * activity timeline + notes. Live via `ticket.updated`.
 */
export function TicketDetailModal({
  id,
  onClose,
  onChanged,
  members,
  sla = DEFAULT_SLA,
}: {
  id: number;
  onClose: () => void;
  onChanged?: () => void;
  /** Inbox teammates for the assignee picker (owners/admins pass it). */
  members?: TeamMember[];
  sla?: { normal: number; high: number };
}) {
  const toast = useToast();
  const { user } = useAuth();
  const { on } = useSocket();
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [note, setNote] = useState('');
  const [resolution, setResolution] = useState('');
  const [saving, setSaving] = useState(false);
  const [ctx, setCtx] = useState<ReplacementContext | null>(null);
  const [rsOpen, setRsOpen] = useState(false);
  const [labelBusy, setLabelBusy] = useState<number | null>(null);
  const [order, setOrder] = useState<ContactOrder | null>(null);
  const [orderList, setOrderList] = useState<ContactOrder[]>([]);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [adviseBusy, setAdviseBusy] = useState<'reattempt' | 'return' | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [changingOrder, setChangingOrder] = useState(false);
  const [manualOrder, setManualOrder] = useState('');
  const [closeErr, setCloseErr] = useState('');
  const [editDesc, setEditDesc] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatMsg[] | null>(null);
  const timelineEnd = useRef<HTMLDivElement>(null);

  const assignable = (members ?? []).filter(
    (m) => m.status === 'active' && ['owner', 'admin', 'agent'].includes(m.role),
  );

  const load = useCallback(async () => {
    try {
      const t = await getTicket(id);
      setTicket(t);
      setResolution(t.resolution_note ?? '');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to load ticket');
    }
  }, [id, toast]);

  const loadCtx = useCallback(async () => {
    try {
      setCtx(await getReplacementContext(id));
    } catch {
      setCtx(null);
    }
  }, [id]);

  useEffect(() => {
    load();
    loadCtx();
  }, [load, loadCtx]);

  // Live: a teammate edits it, the customer replies, a parcel is booked.
  useEffect(
    () =>
      on<{ ticketId: number }>('ticket.updated', (p) => {
        if (p.ticketId !== id) return;
        void load();
        void loadCtx();
      }),
    [on, id, load, loadCtx],
  );

  // Recent chat (last 10 messages) so the agent sees the complaint + photos here.
  const convoId = ticket?.conversation_id;
  useEffect(() => {
    if (!convoId) return;
    let alive = true;
    apiFetch<{ rows: ChatMsg[] }>(`/inbox/conversations/${convoId}/messages`, { params: { limit: 10 } })
      .then((r) => alive && setChat([...(r.rows ?? [])].sort((a, b) => a.id - b.id)))
      .catch(() => alive && setChat([]));
    return () => {
      alive = false;
    };
  }, [convoId, ticket?.updated_at]);

  // The linked order's live parcel status from the contact's orders.
  useEffect(() => {
    const phone = ticket?.contact?.phone;
    if (!phone) {
      setOrder(null);
      setOrderList([]);
      setOrdersLoaded(true);
      return;
    }
    const name = ticket?.linked_order_name;
    let alive = true;
    getContactOrders(phone)
      .then((r) => {
        if (!alive) return;
        setOrderList(r.orders);
        setOrder(name ? r.orders.find((o) => sameOrder(o.orderName, name)) ?? null : null);
      })
      .catch(() => {
        if (alive) {
          setOrder(null);
          setOrderList([]);
        }
      })
      .finally(() => alive && setOrdersLoaded(true));
    return () => {
      alive = false;
    };
  }, [ticket?.contact?.phone, ticket?.linked_order_name]);

  const patch = async (body: TicketPatch) => {
    if (!ticket) return;
    setCloseErr('');
    // Closing needs an outcome (the server says the same).
    if (body.status && CLOSED.includes(body.status) && !CLOSED.includes(ticket.status) && !(body.resolutionCode ?? ticket.resolution_code)) {
      setCloseErr('Pick an outcome before closing this ticket');
      return;
    }
    setSaving(true);
    try {
      const t = await updateTicket(id, body);
      setTicket(t);
      onChanged?.();
    } catch (e) {
      const msg = e instanceof ApiError ? e.userMessage : 'Update failed';
      if (/outcome/i.test(msg)) setCloseErr(msg);
      else toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const linkOrder = async (name: string) => {
    if (!name.trim()) return;
    setLinkBusy(true);
    try {
      const t = await updateTicket(id, { linkedOrderName: name });
      setTicket(t);
      setChangingOrder(false);
      setManualOrder('');
      onChanged?.();
      void loadCtx();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to link order');
    } finally {
      setLinkBusy(false);
    }
  };

  const submitNote = async () => {
    if (!note.trim()) return;
    setSaving(true);
    try {
      const t = await addTicketNote(id, note.trim());
      setTicket(t);
      setNote('');
      onChanged?.();
      setTimeout(() => timelineEnd.current?.scrollIntoView({ block: 'nearest' }), 50);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to add note');
    } finally {
      setSaving(false);
    }
  };

  const downloadLabel = async (shipmentId: number) => {
    setLabelBusy(shipmentId);
    try {
      const res = await generateLabels([shipmentId]);
      const url = res.labels[0]?.url;
      if (url) window.open(url, '_blank');
      else toast.error('Label not ready yet — try again in a moment.');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not fetch label');
    } finally {
      setLabelBusy(null);
    }
  };

  // Shipper advice (re-attempt / return) — only for a parcel that was ATTEMPTED
  // or failed and is not already on its way back.
  const parcelStatus = (order?.shipmentStatus || '').toLowerCase();
  const canAdvise =
    order?.shipmentId != null && !order.cancelled && /attempt|fail/.test(parcelStatus) && !/return/.test(parcelStatus);

  const advise = async (action: 'reattempt' | 'return') => {
    if (!order?.shipmentId || !ticket) return;
    const verb = action === 'reattempt' ? 're-attempt' : 'return';
    setAdviseBusy(action);
    try {
      const res = await sendShipperAdvice(order.shipmentId, action, `Ticket ${ticket.ticket_number}: ${verb} requested`);
      if (!res.ok) {
        toast.error('Courier did not accept it — the parcel may not be attempted yet.');
        return;
      }
      toast.success(action === 'reattempt' ? 'Re-attempt requested' : 'Return requested');
      try {
        setTicket(await addTicketNote(id, `Requested ${verb} from courier for ${ticket.linked_order_name ?? 'the parcel'}.`));
      } catch {
        /* note is best-effort */
      }
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Request failed');
    } finally {
      setAdviseBusy(null);
    }
  };

  const open = ticket ? OPEN.includes(ticket.status) : false;
  const age = ticket ? durationLabel(ticket.created_at, ticket.closed_at) : null;
  const breach = open && !!age && !!ticket && age.mins >= ticketSlaHours(ticket.priority, sla) * 60;
  const total = order ? money(order.total, order.currency) : null;
  const cod = order && order.outstanding && order.outstanding > 0 ? money(order.outstanding, order.currency) : null;
  const sel = 'rounded-lg border border-line bg-surface px-2.5 py-2 text-sm text-ink disabled:opacity-60';

  return (
    <>
      <Modal open onClose={onClose} size="xl" title={ticket ? `Ticket ${ticket.ticket_number}` : 'Ticket'}>
        {!ticket ? (
          <div className="grid gap-4 p-5 md:grid-cols-[1.35fr_1fr]">
            <div className="space-y-3">
              <Skeleton className="h-7 w-2/3" />
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
            <Skeleton className="h-72 w-full" />
          </div>
        ) : (
          <div className="grid gap-0 divide-line md:grid-cols-[1.35fr_1fr] md:divide-x">
            {/* ───────── Left: the case + actions ───────── */}
            <div className="min-w-0 space-y-4 p-5">
              {/* Header */}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="-mb-0.5 text-lg font-bold text-ink">{ticketTypeLabel(ticket.type)}</h3>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ticketStatusColor(ticket.status)}`}>
                    {ticketStatusLabel(ticket.status)}
                  </span>
                  {age && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
                        breach ? 'bg-rose-100 text-rose-700' : 'bg-sunken text-muted',
                      )}
                      title={open ? `SLA ${ticketSlaHours(ticket.priority, sla)}h` : undefined}
                    >
                      <Clock size={11} /> {open ? (breach ? 'overdue ·' : 'open') : 'closed in'} {age.label}
                    </span>
                  )}
                  {ticket.priority === 'high' && (
                    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">High</span>
                  )}
                </div>
                {(() => {
                  const creator = ticket.events.find((e) => e.kind === 'created')?.user_name;
                  return (
                    <p className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-muted">
                      {ticket.created_by === 'ai' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-violet-600">
                          <Bot size={12} /> Opened by AI
                        </span>
                      ) : (
                        <span className="font-medium">Opened by {creator || 'agent'}</span>
                      )}
                      <span>·</span>
                      <span>{ticket.contact?.name || ticket.contact?.phone || '—'}</span>
                      {ticket.first_response_at && (
                        <>
                          <span>·</span>
                          <span>first reply after {durationLabel(ticket.created_at, ticket.first_response_at).label}</span>
                        </>
                      )}
                    </p>
                  );
                })()}
              </div>

              {/* No linked order (or re-linking) */}
              {(!ticket.linked_order_name || changingOrder) && (
                <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/50 p-3.5">
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-700">
                    <Package size={13} /> {changingOrder ? 'Change linked order' : 'No order linked'}
                    {changingOrder && (
                      <button type="button" onClick={() => setChangingOrder(false)} className="ml-auto text-xs font-medium normal-case tracking-normal text-muted hover:text-ink">
                        Cancel
                      </button>
                    )}
                  </div>
                  <p className="mb-2 text-xs text-muted">Link an order to see its parcel and book a parcel for it.</p>
                  {orderList.length > 0 && (
                    <div className="space-y-1.5">
                      {orderList.slice(0, 5).map((o) => (
                        <button
                          key={o.orderGid}
                          type="button"
                          disabled={linkBusy}
                          onClick={() => linkOrder(o.orderName ?? '')}
                          className="flex w-full items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-left hover:border-brand-500 disabled:opacity-50"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-semibold text-ink">
                              {o.orderName}
                              {o.total != null && (
                                <span className="ml-1.5 font-normal text-muted">
                                  {o.currency ? o.currency + ' ' : ''}
                                  {o.total.toLocaleString()}
                                </span>
                              )}
                            </span>
                            {o.itemsSummary && <span className="block truncate text-xs text-muted">{o.itemsSummary}</span>}
                          </span>
                          <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px]', orderStatusTone(o))}>{orderDisplayStatus(o)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <form
                    className="mt-2 flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void linkOrder(manualOrder);
                    }}
                  >
                    <input
                      value={manualOrder}
                      onChange={(e) => setManualOrder(e.target.value)}
                      placeholder="Or type an order # (e.g. 1042)"
                      className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm"
                    />
                    <button type="submit" disabled={linkBusy || !manualOrder.trim()} className="rounded-lg border border-line px-3 text-sm font-semibold text-ink disabled:opacity-50">
                      Link
                    </button>
                  </form>
                </div>
              )}

              {/* Linked order + parcel */}
              {ticket.linked_order_name && !changingOrder && (
                <div className="rounded-xl border border-line p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                      <Package size={13} /> Linked order
                      <button
                        type="button"
                        onClick={() => setChangingOrder(true)}
                        className="ml-1 text-xs font-medium normal-case tracking-normal text-brand-700 hover:underline"
                      >
                        Change
                      </button>
                    </div>
                    {order && <span className={cn('rounded-full px-2 py-0.5 text-xs', orderStatusTone(order))}>{orderDisplayStatus(order)}</span>}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-sm">
                    <Link href={`/orders/${encodeURIComponent(ticket.linked_order_name.replace(/^#/, ''))}`} className="truncate font-semibold text-ink hover:underline">
                      {ticket.linked_order_name}
                    </Link>
                    <span className="shrink-0 whitespace-nowrap text-muted">{order?.createdAt ? fmtDate(order.createdAt) : ''}</span>
                  </div>
                  {!order && ordersLoaded && (
                    <p className="mt-1 text-xs text-muted">
                      Not in this customer&apos;s recent orders.{' '}
                      <Link href={`/orders/${encodeURIComponent(ticket.linked_order_name.replace(/^#/, ''))}`} className="text-brand-700 hover:underline">
                        Open the order
                      </Link>
                    </p>
                  )}
                  {order?.itemsSummary && <p className="mt-1 line-clamp-2 break-words text-xs text-muted">{order.itemsSummary}</p>}
                  {total && (
                    <div className="mt-1 text-sm font-medium text-ink">
                      {total}
                      {cod && <span className="text-rose-600"> · COD {cod}</span>}
                    </div>
                  )}
                  {order && (
                    <div className="mt-3 flex">
                      {parcelSteps(order).map((s, i) => (
                        <div key={i} className="relative flex-1 text-center">
                          <div
                            className={cn(
                              'h-1 rounded-full',
                              s.state === 'done' && 'bg-brand-500',
                              s.state === 'cur' && 'bg-blue-500',
                              s.state === 'bad' && 'bg-rose-500',
                              s.state === 'todo' && 'bg-sunken',
                            )}
                          />
                          <span
                            className={cn(
                              'mt-1 block text-[10px] font-semibold uppercase tracking-wide',
                              s.state === 'done' && 'text-brand-700',
                              s.state === 'cur' && 'text-blue-600',
                              s.state === 'bad' && 'text-rose-600',
                              s.state === 'todo' && 'text-muted',
                            )}
                          >
                            {s.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {order?.trackingNumber && (
                    <div className="mt-2.5 flex items-center gap-1.5 text-xs text-muted">
                      <Truck size={12} />
                      <span className="capitalize">{order.courierType ?? 'Courier'}</span>
                      {order.trackingUrl ? (
                        <a href={order.trackingUrl} target="_blank" rel="noopener noreferrer" className="truncate text-brand-700 hover:underline">
                          {order.trackingNumber}
                        </a>
                      ) : (
                        <span className="truncate">· {order.trackingNumber}</span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Issue (editable) */}
              <div>
                <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  Issue
                  {editDesc === null && (
                    <button type="button" onClick={() => setEditDesc(ticket.description ?? '')} className="text-muted hover:text-ink" aria-label="Edit issue">
                      <Pencil size={12} />
                    </button>
                  )}
                </div>
                {editDesc === null ? (
                  <p className="whitespace-pre-wrap text-sm text-ink">{ticket.description || <span className="text-muted">No description</span>}</p>
                ) : (
                  <div>
                    <textarea value={editDesc} onChange={(e) => setEditDesc(e.target.value)} rows={3} className="block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm" />
                    <div className="mt-1.5 flex gap-2">
                      <button
                        disabled={saving}
                        onClick={async () => {
                          await patch({ description: editDesc });
                          setEditDesc(null);
                        }}
                        className="rounded-lg bg-ink px-3 py-1 text-sm text-surface disabled:opacity-50"
                      >
                        Save
                      </button>
                      <button onClick={() => setEditDesc(null)} className="text-sm text-muted">
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Recent chat */}
              {chat && chat.length > 0 && (
                <div className="rounded-xl border border-line bg-sunken/50 p-3">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Recent chat</div>
                  <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                    {chat.map((m) => (
                      <div key={m.id} className={cn('flex', m.direction === 'outbound' ? 'justify-end' : 'justify-start')}>
                        <div
                          className={cn(
                            'max-w-[85%] rounded-lg px-2.5 py-1.5 text-xs',
                            m.direction === 'outbound' ? 'bubble-out' : 'border border-line bg-surface text-ink',
                          )}
                        >
                          {(m.message_type === 'image' || m.message_type === 'sticker') && m.media_url ? (
                            <a href={m.media_url} target="_blank" rel="noopener noreferrer">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={m.media_url} alt="" className="mb-1 h-20 w-28 rounded object-cover" />
                            </a>
                          ) : m.message_type !== 'text' && !m.content ? (
                            <span className="inline-flex items-center gap-1 text-muted">
                              <ImageIcon size={11} /> {m.message_type}
                            </span>
                          ) : null}
                          {m.content && <span className="whitespace-pre-wrap break-words">{m.content}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Resolve action rail */}
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Resolve</div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/inbox/${ticket.conversation_id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-sunken"
                  >
                    <MessageSquare size={15} /> Message customer
                  </Link>
                  {order?.trackingUrl && (
                    <a
                      href={order.trackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-sunken"
                    >
                      <ExternalLink size={15} /> Track parcel
                    </a>
                  )}
                  {canAdvise && (
                    <>
                      <button
                        onClick={() => advise('reattempt')}
                        disabled={adviseBusy !== null}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-sunken disabled:opacity-50"
                      >
                        <RotateCcw size={15} /> {adviseBusy === 'reattempt' ? 'Requesting…' : 'Request reattempt'}
                      </button>
                      <button
                        onClick={() => advise('return')}
                        disabled={adviseBusy !== null}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-sunken disabled:opacity-50"
                      >
                        <Undo2 size={15} /> {adviseBusy === 'return' ? 'Requesting…' : 'Request return'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Replacement / re-ship parcels */}
              {ctx && (ctx.replacements.length > 0 || ctx.couriers.length > 0) && (
                <div className="rounded-xl border border-line p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                      <PackageCheck size={13} /> Replacement / re-ship parcels
                    </div>
                    {ctx.couriers.length > 0 && (
                      <button onClick={() => setRsOpen(true)} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                        <Plus size={13} /> New
                      </button>
                    )}
                  </div>
                  {ctx.replacements.length === 0 ? (
                    <p className="text-xs text-muted">
                      None yet. Use <b>Replacement</b> for a wrong / damaged item (deliver new + collect old) or{' '}
                      <b>Re-ship</b> for a missing item.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {ctx.replacements.map((r) => (
                        <div key={r.id} className="flex items-center gap-2 rounded-md border border-line bg-sunken/60 px-2.5 py-2 text-sm">
                          <Package size={14} className="shrink-0 text-muted" />
                          <div className="min-w-0 flex-1">
                            <div className="font-medium capitalize text-ink">
                              {r.courierLabel}
                              <span className="ml-1 text-xs font-normal text-muted">· {r.status}</span>
                            </div>
                            {r.trackingNumber && (
                              <div className="truncate text-xs text-muted">
                                {r.trackingUrl ? (
                                  <a href={r.trackingUrl} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">
                                    {r.trackingNumber}
                                  </a>
                                ) : (
                                  r.trackingNumber
                                )}
                              </div>
                            )}
                          </div>
                          <button
                            onClick={() => downloadLabel(r.id)}
                            disabled={labelBusy === r.id}
                            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-muted hover:text-ink disabled:opacity-50"
                            title="Download shipping label"
                          >
                            <Printer size={13} />
                            {labelBusy === r.id ? '…' : 'Label'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Outcome */}
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Outcome</div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Outcome"
                    value={ticket.resolution_code ?? ''}
                    disabled={saving}
                    onChange={(e) => patch({ resolutionCode: e.target.value })}
                    className={cn(sel, closeErr && !ticket.resolution_code && 'border-rose-400')}
                  >
                    <option value="">What was done…</option>
                    {RESOLUTION_CODES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <select aria-label="Reason" value={ticket.reason_code ?? ''} disabled={saving} onChange={(e) => patch({ reasonCode: e.target.value })} className={sel}>
                    <option value="">Why it happened…</option>
                    {REASON_CODES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                {closeErr && <p className="mt-1.5 text-xs font-semibold text-rose-600">{closeErr}</p>}
              </div>

              {/* Status / assignee / priority / type */}
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted">Status</span>
                  <select
                    value={ticket.status}
                    disabled={saving}
                    onChange={(e) => patch({ status: e.target.value as TicketStatus })}
                    className={cn(sel, 'mt-1 block w-full')}
                  >
                    {TICKET_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {ticketStatusLabel(s)}
                      </option>
                    ))}
                  </select>
                </label>
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted">Assignee</span>
                  {assignable.length > 0 ? (
                    <select
                      aria-label="Assignee"
                      value={ticket.assigned_user_id ?? ''}
                      disabled={saving}
                      onChange={(e) => patch({ assignedUserId: e.target.value ? Number(e.target.value) : null })}
                      className={cn(sel, 'mt-1 block w-full')}
                    >
                      <option value="">Unassigned</option>
                      {assignable.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                          {m.id === user?.id ? ' (you)' : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="mt-1 flex h-[38px] items-center gap-2">
                      <span className="truncate text-sm text-ink">{ticket.assigned_user?.name || 'Unassigned'}</span>
                      <div className="ml-auto flex shrink-0 gap-2">
                        {user && ticket.assigned_user_id !== user.id && (
                          <button disabled={saving} onClick={() => patch({ assignedUserId: user.id })} className="text-xs text-brand-700 hover:underline">
                            To me
                          </button>
                        )}
                        {ticket.assigned_user_id != null && (
                          <button disabled={saving} onClick={() => patch({ assignedUserId: null })} className="text-xs text-muted hover:underline">
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <label className="block">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted">Priority</span>
                  <select
                    value={ticket.priority === 'high' ? 'high' : 'normal'}
                    disabled={saving}
                    onChange={(e) => patch({ priority: e.target.value as 'normal' | 'high' })}
                    className={cn(sel, 'mt-1 block w-full')}
                  >
                    <option value="normal">Normal · {sla.normal}h SLA</option>
                    <option value="high">High · {sla.high}h SLA</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted">Type</span>
                  <select value={ticket.type} disabled={saving} onChange={(e) => patch({ type: e.target.value })} className={cn(sel, 'mt-1 block w-full')}>
                    {TICKET_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {ticketTypeLabel(t)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Resolution note */}
              <div>
                <label className="text-xs font-semibold uppercase tracking-wide text-muted" htmlFor={`res-${id}`}>
                  Resolution note
                </label>
                <textarea
                  id={`res-${id}`}
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  rows={2}
                  className="mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm"
                  placeholder="What was decided / done…"
                />
                <button
                  disabled={saving || resolution === (ticket.resolution_note ?? '')}
                  onClick={() => patch({ resolutionNote: resolution })}
                  className="mt-2 rounded-lg bg-ink px-3 py-1.5 text-sm text-surface disabled:opacity-50"
                >
                  Save note
                </button>
              </div>
            </div>

            {/* ───────── Right: activity ───────── */}
            <div className="min-w-0 bg-sunken/40 p-5 md:rounded-r-2xl">
              <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Activity</div>
              <div className="relative max-h-[30rem] overflow-y-auto pr-1">
                <div className="absolute bottom-1 left-[5px] top-1 w-px bg-line" />
                <div className="space-y-3.5">
                  {ticket.events.map((ev) => {
                    const dot =
                      ev.kind === 'replacement_booked' || ev.kind === 'replacement_returned'
                        ? 'bg-rose-500'
                        : ev.kind === 'ack_failed'
                          ? 'bg-amber-500'
                          : ev.actor === 'ai'
                            ? 'bg-violet-500'
                            : ev.actor === 'customer'
                              ? 'bg-blue-500'
                              : 'bg-brand-600';
                    const who =
                      ev.user_name ||
                      (ev.actor === 'ai' ? 'AI' : ev.actor === 'customer' ? ticket.contact?.name || 'Customer' : ev.kind === 'auto_closed' || ev.kind === 'ack_failed' ? 'System' : 'Agent');
                    return (
                      <div key={ev.id} className="relative pl-5">
                        <span className={cn('absolute left-0 top-1 h-[11px] w-[11px] rounded-full ring-2 ring-surface', dot)} />
                        <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                          <span className="font-bold text-ink">{who}</span>
                          <span>{eventLabel(ev.kind)}</span>
                          <span className="ml-auto whitespace-nowrap">{fmtDateTime(ev.created_at)}</span>
                        </div>
                        {ev.body && <EventBody body={ev.body} />}
                      </div>
                    );
                  })}
                  <div ref={timelineEnd} />
                </div>
              </div>

              <div className="mt-3 border-t border-line pt-3">
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      void submitNote();
                    }
                  }}
                  rows={2}
                  className="block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm"
                  placeholder="Add an internal note… (Ctrl+Enter)"
                />
                <button
                  disabled={saving || !note.trim()}
                  onClick={submitNote}
                  className="mt-2 rounded-lg bg-brand-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
                >
                  Add note
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {rsOpen && ctx && (
        <ReplacementShipmentModal
          ticketId={id}
          context={ctx}
          onClose={() => setRsOpen(false)}
          onBooked={() => {
            load();
            loadCtx();
            onChanged?.();
          }}
        />
      )}
    </>
  );
}
