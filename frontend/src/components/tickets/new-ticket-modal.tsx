'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/toast';
import { useAuth } from '@/context/auth-context';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { TeamMember } from '@/lib/crm-types';
import { orderDisplayStatus, orderStatusTone, type ContactOrders } from '@/lib/contact-orders';
import {
  createTicket,
  DEFAULT_SLA,
  fillTicketTemplate,
  getTicketSettings,
  normalizeOrderInput,
  ticketTypeLabel,
  TICKET_TYPE_HINT,
  TICKET_TYPE_ORDER,
  type TicketDetail,
  type TicketListItem,
  type TicketSettings,
} from '@/lib/tickets';
import {
  FieldLabel,
  Segmented,
  SummaryCard,
  SummaryRow,
  Thumb,
  TICKET_TYPE_ICON,
  WhatsAppPreview,
  fieldCls,
} from './form-parts';

interface ChatPhoto {
  id: number;
  media_url: string;
}

/**
 * New ticket (opened from a chat). Type cards (keys 1–8), the customer's
 * orders as cards, issue + chat photos, assignee + priority with SLA, and a
 * side summary with the exact WhatsApp message the customer will get.
 */
export function NewTicketModal({
  conversationId,
  customerName,
  customerPhone,
  orders,
  lastInboundText,
  members,
  existing,
  onClose,
  onCreated,
  onOpenExisting,
}: {
  conversationId: number;
  customerName?: string | null;
  customerPhone?: string | null;
  orders?: ContactOrders | null;
  lastInboundText?: string | null;
  members?: TeamMember[];
  /** The chat's open ticket, if any (creating then adds to it). */
  existing?: TicketListItem | null;
  onClose: () => void;
  onCreated: (t: TicketDetail) => void;
  onOpenExisting?: () => void;
}) {
  const toast = useToast();
  const { user } = useAuth();
  const [type, setType] = useState('');
  const [order, setOrder] = useState(() =>
    orders && orders.count === 1 && orders.orders[0]?.orderName ? orders.orders[0].orderName : '',
  );
  const [typed, setTyped] = useState('');
  const [desc, setDesc] = useState(lastInboundText ?? '');
  const [photos, setPhotos] = useState<ChatPhoto[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [assignId, setAssignId] = useState<number | null>(user?.id ?? null);
  const [priority, setPriority] = useState<'normal' | 'high'>('normal');
  const [notify, setNotify] = useState(true);
  const [settings, setSettings] = useState<TicketSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    getTicketSettings()
      .then((s) => {
        setSettings(s);
        setNotify(s.ackEnabled);
      })
      .catch(() => undefined);
    apiFetch<{ rows: Array<{ id: number; direction: string; message_type: string; media_url: string | null }> }>(
      `/inbox/conversations/${conversationId}/messages`,
      { params: { limit: 40 } },
    )
      .then((r) =>
        setPhotos(
          (r.rows ?? [])
            .filter((m) => m.direction === 'inbound' && (m.message_type === 'image' || m.message_type === 'sticker') && m.media_url)
            .slice(0, 6)
            .map((m) => ({ id: m.id, media_url: m.media_url as string })),
        ),
      )
      .catch(() => setPhotos([]));
  }, [conversationId]);

  // Keys 1–8 pick a type (not while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /input|textarea|select/i.test(el.tagName)) return;
      const n = Number(e.key);
      if (n >= 1 && n <= TICKET_TYPE_ORDER.length) setType(TICKET_TYPE_ORDER[n - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const sla = settings?.slaHours ?? DEFAULT_SLA;
  const assignable = (members ?? []).filter(
    (m) => m.status === 'active' && ['owner', 'admin', 'agent'].includes(m.role),
  );
  const ownerName =
    assignId == null ? 'Unassigned' : assignId === user?.id ? `${user?.name ?? 'Me'} (you)` : assignable.find((m) => m.id === assignId)?.name ?? '—';
  const orderRef = typed.trim() ? normalizeOrderInput(typed) : order;
  const ack = settings ? fillTicketTemplate(settings.ackText, { ticket_number: 'DSP-…', order: orderRef }) : '';

  const reason = !type ? 'Pick what happened to continue.' : null;

  const submit = async () => {
    if (reason || busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      const t = await createTicket({
        conversationId,
        type,
        description: desc.trim() || undefined,
        linkedOrderName: orderRef || undefined,
        assignedUserId: assignId ?? undefined,
        priority,
        notifyCustomer: notify,
        attachMessageIds: picked.length ? picked : undefined,
      });
      if (t.reused) toast.info(`Added to open ticket ${t.ticket_number}`);
      else toast.success(`Ticket ${t.ticket_number} created${notify ? ' · customer notified' : ''}`);
      onCreated(t);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to create ticket');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const typeCards = useMemo(
    () =>
      TICKET_TYPE_ORDER.map((t, i) => {
        const Icon = TICKET_TYPE_ICON[t];
        const on = type === t;
        return (
          <button
            key={t}
            type="button"
            onClick={() => setType(t)}
            aria-pressed={on}
            className={cn(
              'relative grid min-h-[76px] gap-0.5 rounded-xl border p-2.5 text-left transition',
              on ? 'border-brand-600 bg-brand-50' : 'border-line bg-surface hover:border-muted/40',
            )}
          >
            <Icon size={18} className={on ? 'text-brand-700' : 'text-muted'} />
            <kbd className="absolute right-2 top-2 rounded border border-line px-1 text-[10px] font-semibold text-muted">{i + 1}</kbd>
            <span className={cn('text-sm font-bold', on ? 'text-brand-800' : 'text-ink')}>{ticketTypeLabel(t)}</span>
            <span className="text-xs leading-snug text-muted">{TICKET_TYPE_HINT[t]}</span>
          </button>
        );
      }),
    [type],
  );

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={customerName ? `New ticket · ${customerName}` : 'New ticket'}
      footer={
        <div className="flex w-full flex-wrap items-center gap-3" data-nkx-formfoot="">
          <span className="min-w-[180px] flex-1 text-sm">
            {reason ? (
              <span className="font-semibold text-rose-600">{reason}</span>
            ) : existing ? (
              <span className="text-muted">Adds to {existing.ticket_number}.</span>
            ) : (
              <span className="text-muted">Creates a new ticket{notify ? ' and sends the number on WhatsApp' : ''}.</span>
            )}
          </span>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!!reason} loading={saving}>
            {existing ? 'Add to open ticket' : 'Create ticket'}
          </Button>
        </div>
      }
    >
      <div className="grid md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]" data-nkx-form="">
        <div className="grid content-start gap-4 p-5">
          {customerPhone && <p className="-mt-2 text-sm text-muted">{customerPhone}</p>}
          {existing && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span className="flex-1">
                This chat already has an open ticket <b>{existing.ticket_number} · {ticketTypeLabel(existing.type)}</b>. Creating
                adds your note and photos to it.
              </span>
              {onOpenExisting && (
                <button type="button" onClick={onOpenExisting} className="shrink-0 font-semibold underline">
                  Open it
                </button>
              )}
            </div>
          )}

          <div>
            <FieldLabel required hint="keys 1–8">
              What happened?
            </FieldLabel>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{typeCards}</div>
          </div>

          <div>
            <FieldLabel hint={orders?.count ? `${orders.count} order${orders.count === 1 ? '' : 's'}` : undefined}>Which order?</FieldLabel>
            <div className="grid gap-2">
              {(orders?.orders ?? []).slice(0, 4).map((o) => {
                const on = !typed.trim() && order === o.orderName;
                return (
                  <button
                    key={o.orderGid}
                    type="button"
                    onClick={() => {
                      setTyped('');
                      setOrder(on ? '' : o.orderName ?? '');
                    }}
                    aria-pressed={on}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition',
                      on ? 'border-brand-600 bg-brand-50' : 'border-line bg-surface hover:border-muted/40',
                    )}
                  >
                    <Thumb title={o.itemsSummary || o.orderName || '#'} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink">
                        {o.orderName}
                        {o.total != null && (
                          <span className="font-medium text-muted">
                            {' '}
                            · {o.currency ? `${o.currency} ` : ''}
                            {o.total.toLocaleString()}
                          </span>
                        )}
                      </span>
                      {o.itemsSummary && <span className="block truncate text-xs text-muted">{o.itemsSummary}</span>}
                    </span>
                    <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold', orderStatusTone(o))}>{orderDisplayStatus(o)}</span>
                    {on && <Check size={16} className="shrink-0 text-brand-700" />}
                  </button>
                );
              })}
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onBlur={() => setTyped((v) => normalizeOrderInput(v))}
                placeholder={orders?.count ? 'Not listed? Type an order # (e.g. 1042)' : 'Order # (optional) — e.g. 1042'}
                className={fieldCls}
                aria-label="Order number"
              />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="nt-desc">Issue</FieldLabel>
            <textarea id="nt-desc" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What is the problem?" className={fieldCls} />
            {lastInboundText && desc !== lastInboundText && (
              <button type="button" onClick={() => setDesc(lastInboundText)} className="mt-1.5 rounded-full border border-dashed border-line px-2.5 py-1 text-xs text-muted hover:text-ink">
                ↳ Use the last customer message
              </button>
            )}
            {photos.length > 0 && (
              <div className="mt-3">
                <FieldLabel hint="tap to attach">Photos from the chat</FieldLabel>
                <div className="flex flex-wrap gap-2">
                  {photos.map((p) => {
                    const on = picked.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setPicked((cur) => (on ? cur.filter((x) => x !== p.id) : [...cur, p.id]))}
                        className={cn('relative h-16 w-16 overflow-hidden rounded-lg border-2', on ? 'border-brand-600' : 'border-transparent')}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.media_url} alt="Photo from the customer" className="h-full w-full object-cover" />
                        {on && (
                          <span className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-brand-600 text-white">
                            <Check size={12} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="nt-assign">Assign to</FieldLabel>
              <select
                id="nt-assign"
                value={assignId ?? ''}
                onChange={(e) => setAssignId(e.target.value ? Number(e.target.value) : null)}
                className={fieldCls}
              >
                {user && <option value={user.id}>{user.name} (you)</option>}
                {assignable
                  .filter((m) => m.id !== user?.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                <option value="">Unassigned (team pool)</option>
              </select>
            </div>
            <div>
              <FieldLabel>Priority</FieldLabel>
              <Segmented
                label="Priority"
                value={priority}
                onChange={setPriority}
                options={[
                  { value: 'normal', label: `Normal · ${sla.normal}h` },
                  { value: 'high', label: `High · ${sla.high}h`, tone: 'danger' },
                ]}
              />
            </div>
          </div>
        </div>

        {/* Side: summary + customer message */}
        <div className="grid content-start gap-4 border-line bg-sunken/60 p-5 max-md:border-t md:border-l">
          <div>
            <FieldLabel>Summary</FieldLabel>
            <SummaryCard>
              <SummaryRow label="Type">{type ? ticketTypeLabel(type) : '—'}</SummaryRow>
              <SummaryRow label="Order">{orderRef || '—'}</SummaryRow>
              <SummaryRow label="Photos">{picked.length || 'None'}</SummaryRow>
              <SummaryRow label="Owner">{ownerName}</SummaryRow>
              <SummaryRow label="Due">{priority === 'high' ? `within ${sla.high}h` : `within ${sla.normal}h`}</SummaryRow>
            </SummaryCard>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-muted">Message to customer</span>
              <Switch checked={notify} onChange={setNotify} label="Send the ticket number to the customer" size="sm" />
            </div>
            {existing ? (
              <p className="rounded-xl border border-line bg-surface p-3 text-sm text-muted">No new message — the chat already has a ticket.</p>
            ) : notify ? (
              <WhatsAppPreview text={ack || 'Loading…'} />
            ) : (
              <p className="rounded-xl border border-line bg-surface p-3 text-sm text-muted">The customer will not be messaged.</p>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
