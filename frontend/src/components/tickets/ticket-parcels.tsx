'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, ExternalLink, ListTree, Package, Plus, Printer } from 'lucide-react';
import { AnchoredPopover } from '@/components/ui/popover';
import { CourierLogo, type CourierBrand } from '@/components/icons/brand-logo';
import OrderTrackingModal from '@/components/inbox/order-tracking-modal';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { generateLabels } from '@/lib/couriers';
import { cn, fmtDateTime } from '@/lib/utils';
import type { ContactOrder } from '@/lib/contact-orders';
import type { ReplacementContext, ReplacementRow } from '@/lib/tickets';
import { MissingPic, SwapPic } from './replacement-shipment-modal';

type Kind = 'exchange' | 'resend';

/** Which kind fits the ticket type (marked "Suggested"). */
const suggestedKind = (ticketType: string): Kind | null =>
  ticketType === 'missing' ? 'resend' : ['damaged', 'wrong_item', 'exchange'].includes(ticketType) ? 'exchange' : null;

const STATUS: Record<string, { label: string; tone: string; step: number }> = {
  booked: { label: 'Booked', tone: 'bg-blue-50 text-blue-700', step: 0 },
  ready_for_pickup: { label: 'Ready for pickup', tone: 'bg-blue-50 text-blue-700', step: 0 },
  picked_up: { label: 'Picked up', tone: 'bg-blue-50 text-blue-700', step: 1 },
  in_transit: { label: 'In transit', tone: 'bg-blue-50 text-blue-700', step: 2 },
  out_for_delivery: { label: 'Out for delivery', tone: 'bg-blue-50 text-blue-700', step: 2 },
  attempted: { label: 'Delivery attempted', tone: 'bg-amber-50 text-amber-800', step: 2 },
  address_issue: { label: 'Address issue', tone: 'bg-amber-50 text-amber-800', step: 0 },
  delivered: { label: 'Delivered', tone: 'bg-brand-50 text-brand-700', step: 3 },
  failed: { label: 'Failed / returning', tone: 'bg-rose-50 text-rose-700', step: -1 },
  returned: { label: 'Returned', tone: 'bg-rose-50 text-rose-700', step: -1 },
  cancelled: { label: 'Cancelled', tone: 'bg-sunken text-muted', step: -1 },
};

function KindCard({
  kind,
  suggested,
  disabled,
  onClick,
  compact,
}: {
  kind: Kind;
  suggested?: boolean;
  disabled?: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  const swap = kind === 'exchange';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'relative flex items-center gap-3 rounded-xl border-[1.5px] text-left transition disabled:cursor-not-allowed disabled:opacity-50',
        compact ? 'p-2.5' : 'p-3',
        suggested ? 'border-brand-600 bg-brand-50' : 'border-line bg-surface hover:border-brand-500',
      )}
    >
      {swap ? <SwapPic /> : <MissingPic />}
      <span className="min-w-0">
        <span className="block text-sm font-bold text-ink">{swap ? 'Replacement' : 'Re-ship missing item'}</span>
        <span className="block text-xs text-muted">
          {swap ? 'Deliver new + collect old, same visit' : 'Deliver only what was left out'}
        </span>
      </span>
      {suggested && (
        <span className="absolute right-2 top-2 rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-bold text-white">Suggested</span>
      )}
    </button>
  );
}

function ParcelRow({ r, onTrack }: { r: ReplacementRow; onTrack: (r: ReplacementRow) => void }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [labelBusy, setLabelBusy] = useState(false);
  const st = STATUS[r.status] ?? { label: r.status.replace(/_/g, ' '), tone: 'bg-sunken text-muted', step: 0 };
  const swap = r.kind === 'exchange';
  const steps = ['Booked', 'Picked up', 'In transit', 'Delivered', ...(swap ? ['Old item back'] : [])];
  const reached = (i: number) => {
    if (i === 4) return !!r.receivedAt;
    if (st.step < 0) return i <= 2; // failed / returned: it got as far as transit
    return i <= st.step;
  };

  const copy = async () => {
    if (!r.trackingNumber) return;
    try {
      await navigator.clipboard.writeText(r.trackingNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not copy');
    }
  };
  const label = async () => {
    setLabelBusy(true);
    try {
      const res = await generateLabels([r.id]);
      const url = res.labels[0]?.url;
      if (url) window.open(url, '_blank');
      else toast.error('Label not ready yet — try again in a moment.');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not fetch label');
    } finally {
      setLabelBusy(false);
    }
  };

  return (
    <div
      className={cn(
        'grid gap-2.5 rounded-xl border border-line border-l-4 bg-surface p-3',
        r.kind === 'exchange' ? 'border-l-amber-500' : r.kind === 'resend' ? 'border-l-brand-500' : 'border-l-line',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <CourierLogo courier={r.courierType as CourierBrand} size="xs" />
        {r.kind && (
          <span className={cn('rounded-full px-2 py-0.5 text-xs font-bold', swap ? 'bg-amber-50 text-amber-800' : 'bg-brand-50 text-brand-700')}>
            {swap ? 'Replacement' : 'Re-ship'}
          </span>
        )}
        <span className={cn('rounded-full px-2 py-0.5 text-xs font-bold', st.tone)}>{st.label}</span>
        <span className="ml-auto whitespace-nowrap text-xs text-muted">{fmtDateTime(r.bookedAt ?? r.createdAt)}</span>
      </div>

      <div className="flex gap-1" aria-label="Parcel progress">
        {steps.map((s, i) => (
          <div key={s} className="flex-1 text-center">
            <div
              className={cn(
                'h-1 rounded-full',
                reached(i) ? (i === 4 ? 'bg-amber-500' : st.step < 0 && i === 2 ? 'bg-rose-500' : 'bg-brand-500') : 'bg-sunken',
              )}
            />
            <span className={cn('mt-1 block text-[10px] font-semibold', reached(i) ? 'text-ink' : 'text-muted')}>{s}</span>
          </div>
        ))}
      </div>

      <div className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
        <div>
          <span className="block text-xs text-muted">Tracking</span>
          {r.trackingNumber ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-ink">
              {r.trackingNumber}
              <button type="button" onClick={copy} className="rounded border border-line px-1.5 py-0.5 font-sans text-xs font-semibold text-muted hover:text-ink" aria-label="Copy tracking number">
                {copied ? <Check size={11} /> : <Copy size={11} />}
              </button>
            </span>
          ) : (
            <span className="text-muted">—</span>
          )}
        </div>
        <div>
          <span className="block text-xs text-muted">Reference</span>
          <span className="font-semibold text-ink">{r.reference ?? '—'}</span>
        </div>
        {r.contents && (
          <div>
            <span className="block text-xs text-muted">Sent</span>
            <span className="font-semibold text-ink">{r.contents}</span>
          </div>
        )}
        {swap ? (
          <div>
            <span className="block text-xs text-muted">Collect from customer</span>
            <span className="font-semibold text-ink">{r.collect ?? 'Old item'}</span>
            {r.receivedAt && <span className="block text-xs font-semibold text-amber-800">Back at the warehouse {fmtDateTime(r.receivedAt)}</span>}
          </div>
        ) : r.codAmount != null ? (
          <div>
            <span className="block text-xs text-muted">Cash to collect</span>
            <span className="font-semibold text-ink">Rs {r.codAmount.toLocaleString()}</span>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={label} disabled={labelBusy} className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-semibold text-ink hover:bg-sunken disabled:opacity-50">
          <Printer size={13} /> {labelBusy ? 'Opening…' : 'Label'}
        </button>
        {r.trackingUrl && (
          <a href={r.trackingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-semibold text-ink hover:bg-sunken">
            <ExternalLink size={13} /> Track
          </a>
        )}
        <button type="button" onClick={() => onTrack(r)} className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-semibold text-ink hover:bg-sunken">
          <ListTree size={13} /> Full tracking
        </button>
      </div>
    </div>
  );
}

/**
 * Ticket cockpit → "Parcels for this ticket". No parcel yet = the two choice
 * cards (Re-ship missing item / Replacement, the one fitting the ticket type is
 * Suggested); booked = rich rows; no courier = an explanation instead of
 * disappearing.
 */
export function TicketParcels({
  ticketType,
  ctx,
  onNew,
}: {
  ticketType: string;
  ctx: ReplacementContext | null;
  onNew: (kind: Kind) => void;
}) {
  const [chooser, setChooser] = useState(false);
  const [trackRow, setTrackRow] = useState<ReplacementRow | null>(null);
  const newRef = useRef<HTMLButtonElement>(null);
  if (!ctx) return null;
  const rows = ctx.replacements;
  const noCourier = ctx.couriers.length === 0;
  const sug = suggestedKind(ticketType);
  const pick = (k: Kind) => {
    setChooser(false);
    onNew(k);
  };

  return (
    <div className="grid gap-3 rounded-xl border border-line p-3.5" data-nkx-parcels="">
      <div className="flex items-center gap-2">
        <Package size={15} className="text-muted" />
        <span className="text-sm font-bold text-ink">Parcels for this ticket</span>
        {rows.length > 0 && <span className="text-xs text-muted">{rows.length} booked</span>}
        {rows.length > 0 && !noCourier && (
          <>
            <button
              ref={newRef}
              type="button"
              onClick={() => setChooser((o) => !o)}
              aria-expanded={chooser}
              className="ml-auto inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-bold text-brand-700 hover:bg-sunken"
            >
              <Plus size={13} /> New parcel
            </button>
            <AnchoredPopover open={chooser} onClose={() => setChooser(false)} anchorRef={newRef} align="end" gap={6} className="w-[min(360px,90vw)] rounded-xl border border-line bg-surface p-2.5 shadow-xl">
              <div className="grid gap-2">
                <KindCard kind="resend" compact suggested={sug === 'resend'} onClick={() => pick('resend')} />
                <KindCard kind="exchange" compact suggested={sug === 'exchange'} onClick={() => pick('exchange')} />
              </div>
            </AnchoredPopover>
          </>
        )}
      </div>

      {noCourier && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Connect a courier in{' '}
          <Link href="/settings/couriers" className="font-bold underline">
            Settings → Couriers
          </Link>{' '}
          to book a re-ship or replacement.
        </p>
      )}

      {rows.length === 0 && (
        <>
          {!noCourier && <p className="text-sm text-muted">No parcel yet. What does the customer need?</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <KindCard kind="resend" suggested={!noCourier && sug === 'resend'} disabled={noCourier} onClick={() => onNew('resend')} />
            <KindCard kind="exchange" suggested={!noCourier && sug === 'exchange'} disabled={noCourier} onClick={() => onNew('exchange')} />
          </div>
        </>
      )}

      {rows.map((r) => (
        <ParcelRow key={r.id} r={r} onTrack={setTrackRow} />
      ))}

      {trackRow && (
        <OrderTrackingModal
          order={
            {
              orderGid: '',
              orderName: trackRow.reference ?? null,
              financialStatus: null,
              fulfillmentStatus: null,
              shipmentId: trackRow.id,
              shipmentStatus: trackRow.status,
              courierType: trackRow.courierType,
              trackingNumber: trackRow.trackingNumber,
              trackingUrl: trackRow.trackingUrl,
              total: null,
              outstanding: trackRow.codAmount ?? null,
              currency: null,
              createdAt: trackRow.createdAt,
              itemsSummary: trackRow.contents ?? null,
              cancelled: false,
              archived: false,
            } satisfies ContactOrder
          }
          onClose={() => setTrackRow(null)}
        />
      )}
    </div>
  );
}
