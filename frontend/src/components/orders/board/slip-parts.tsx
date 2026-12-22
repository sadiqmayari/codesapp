'use client';

/**
 * Parts of the order slip in the NEW design (lib/design.ts). Rendered only by
 * `useDesign() === 'new'` branches; styled by app/design-new-orders.css
 * (`nko-` classes). Presentational only: every action is passed in by the page
 * that owns the logic.
 */
import { Loader2, Lock, ChevronDown, ExternalLink, RotateCcw, ArchiveRestore, Truck } from 'lucide-react';
import { CourierLogo, isCourierBrand } from '@/components/icons/brand-logo';
import { COURIER_LABELS, STATUS_LABELS, type CourierType, type QueueOrder } from '@/lib/couriers';
import { cn } from '@/lib/utils';

/* ----------------------------------------------------------- city code */
const CITY_CODES: Record<string, string> = {
  karachi: 'KHI', lahore: 'LHE', islamabad: 'ISB', rawalpindi: 'RWP', faisalabad: 'FSD', multan: 'MUX',
  peshawar: 'PEW', quetta: 'UET', sialkot: 'SKT', gujranwala: 'GRW', hyderabad: 'HDD', bahawalpur: 'BHV',
  sargodha: 'SGD', sukkur: 'SKZ', abbottabad: 'ABT', gujrat: 'GJT', sahiwal: 'SWL', mardan: 'MDN',
  'rahim yar khan': 'RYK', 'dera ghazi khan': 'DGK', sheikhupura: 'SKP', jhelum: 'JLM', kasur: 'KSR',
  okara: 'OKR', larkana: 'LRK', mirpur: 'MPR', muzaffarabad: 'MFG', gilgit: 'GIL', skardu: 'KDU',
  nawabshah: 'WNS', 'wah cantt': 'WAH', mianwali: 'MWL', jhang: 'JHG', attock: 'ATK', swat: 'SWT',
  dubai: 'DXB', 'abu dhabi': 'AUH', sharjah: 'SHJ', riyadh: 'RUH', jeddah: 'JED', london: 'LON',
};

/** A three-letter code for a city name: known cities get their usual code, any
 *  other name its first letters (consonants first, so "Chakwal" reads CHK). */
export function cityCode(name: string | null | undefined): string {
  const raw = (name ?? '').trim();
  if (!raw) return '—';
  const key = raw.toLowerCase().replace(/\s+/g, ' ');
  if (CITY_CODES[key]) return CITY_CODES[key];
  const letters = raw.toUpperCase().replace(/[^A-Z]/g, '');
  if (letters.length <= 3) return letters || '—';
  const tail = letters.slice(1).replace(/[AEIOU]/g, '');
  return (letters[0] + (tail.length >= 2 ? tail.slice(0, 2) : letters.slice(1, 3))).slice(0, 3);
}

export function CityCode({ city, size }: { city: string | null | undefined; size?: 'sm' | 'lg' }) {
  return (
    <span className={cn('nko-city', size)} title={city ?? undefined} aria-label={city ?? 'City unknown'}>
      {cityCode(city)}
    </span>
  );
}

/* -------------------------------------------------------------- collect */
/** What the courier takes at the door. mode: cod · adv (after an advance) ·
 *  paid (nothing to take) · got (already taken) · none (cancelled). */
export function CollectBox({
  amount,
  mode,
  big,
  note,
}: {
  amount: string;
  mode: 'cod' | 'adv' | 'paid' | 'got' | 'none';
  big?: boolean;
  note?: string | null;
}) {
  if (mode === 'none') {
    return (
      <span className={cn('nko-collect none', big && 'big')}>
        <i>COLLECT</i>
        <b>Nothing</b>
      </span>
    );
  }
  const label = mode === 'paid' ? 'PREPAID' : mode === 'got' ? 'COLLECTED' : 'COLLECT';
  return (
    <span className={cn('nko-collect', (mode === 'paid' || mode === 'got') && 'paid', mode === 'adv' && 'adv', big && 'big')}>
      <i>{label}</i>
      <b>{amount}</b>
      {note && big ? <small>{note}</small> : null}
    </span>
  );
}

/* ---------------------------------------------------------------- route */
export const ROUTE_STOPS = ['Placed', 'Confirmed', 'Booked', 'On the way', 'Delivered'] as const;
export interface Standing {
  at: 0 | 1 | 2 | 3 | 4;
  tone: 'move' | 'wait' | 'stop' | 'go';
  back?: boolean;
}

/** Where a board row stands on the five stops. Reads only what the row has. */
export function standingOfRow(r: QueueOrder): Standing {
  const sh = r.shipment && r.shipment.status !== 'cancelled' ? r.shipment : null;
  const st = sh?.status ?? null;
  if (st === 'delivered') return { at: 4, tone: 'go' };
  if (st === 'returned' || st === 'failed') return { at: 3, tone: 'stop', back: true };
  if (st === 'attempted') return { at: 3, tone: 'wait' };
  if (st === 'in_transit' || st === 'out_for_delivery' || st === 'picked_up') return { at: 3, tone: 'move' };
  if (st === 'address_issue') return { at: 1, tone: 'wait' };
  if (sh) return { at: 2, tone: 'move' };
  if ((r.fulfillmentStatus ?? 'unfulfilled') !== 'unfulfilled') return { at: 3, tone: 'move' };
  if (r.confirmationStatus === 'confirmed') return { at: 1, tone: 'move' };
  if (r.confirmationStatus === 'undeliverable' || r.confirmationStatus === 'cancelled') return { at: 0, tone: 'stop' };
  return { at: 0, tone: 'wait' };
}

export function MiniRoute({ at, tone, back, className }: Standing & { className?: string }) {
  const cells: React.ReactNode[] = [];
  for (let i = 0; i < 5; i++) {
    if (i) cells.push(<span key={`s${i}`} className={cn(i <= at && 'd', back && i > at && 'b')} />);
    cells.push(<i key={i} className={cn(i < at && 'd', i === at && 'now')} />);
  }
  return (
    <div
      className={cn('nko-route', at === 4 && !back ? 'go' : tone, back && 'back', className)}
      role="img"
      aria-label={`${ROUTE_STOPS[at]}${back ? ', coming back' : ''}`}
    >
      {cells}
    </div>
  );
}

/* -------------------------------------------------------------- courier */
/** Courier wordmark, or its name when there is no logo (manual hand-over). */
export function CourierMark({ courier, className }: { courier: CourierType | string | null | undefined; className?: string }) {
  if (!courier) return null;
  if (isCourierBrand(courier)) return <CourierLogo courier={courier} size="xs" className={className} />;
  return <span className={cn('nko-tag', className)}>{COURIER_LABELS[courier as CourierType] ?? courier}</span>;
}

/* ------------------------------------------------------------ the slip */
const CONF_SAY: Record<QueueOrder['confirmationStatus'], { text: string; tone: 'wait' | 'stop' | null }> = {
  confirmed: { text: 'Confirmed by the customer', tone: null },
  no_response: { text: 'Called, no answer', tone: 'wait' },
  pending: { text: 'Waits for the customer to confirm', tone: 'wait' },
  undeliverable: { text: 'This number is not on WhatsApp', tone: 'stop' },
  cancelled: { text: 'The customer wants to cancel', tone: 'stop' },
  none: { text: 'Not confirmed yet', tone: null },
};

function ageOf(createdAt: string | null): { label: string; late: boolean } | null {
  if (!createdAt) return null;
  const ms = Date.now() - new Date(createdAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const hrs = ms / 3_600_000;
  const label =
    hrs < 1 ? `${Math.max(1, Math.round(ms / 60_000))} min` : hrs < 24 ? `${Math.floor(hrs)} h` : `${Math.floor(hrs / 24)} d`;
  return { label, late: hrs >= 24 };
}

export interface SlipCardProps {
  r: QueueOrder;
  money: (v: number | null) => string;
  picked: boolean;
  /** Waiting is something to act on here (To book / Needs attention). */
  live: boolean;
  canBook: boolean;
  courier: CourierType | null;
  booking: boolean;
  actBusy: boolean;
  lockedName: string | null;
  locked: boolean;
  exception: { tone: 'amber' | 'rose'; text: string; action?: { label: string; run: () => void } } | null;
  onOpen: (e: React.MouseEvent) => void;
  onPick: (shift: boolean) => void;
  onCourier: (c: CourierType) => void;
  onBook: () => void;
  onAdvice: () => void;
  onReceive: () => void;
  onTrack: () => void;
  /** The row's ⋯ menu (built by the page). */
  menu: React.ReactNode;
}

/** One order on a phone: who and what above the tear, the one next step in the
 *  stub. Same actions and the same locks as the legacy card. */
export function SlipCard(p: SlipCardProps) {
  const { r } = p;
  const sh = r.shipment;
  const st = standingOfRow(r);
  const age = ageOf(r.createdAt);
  const isCod = (r.totalOutstanding ?? 0) > 0;
  const adv = (r.advanceAmount ?? 0) > 0;
  const delivered = sh?.status === 'delivered';
  const mode: 'cod' | 'adv' | 'paid' | 'got' = isCod ? (delivered ? 'got' : adv ? 'adv' : 'cod') : 'paid';
  const amount = p.money(isCod ? r.totalOutstanding : r.totalPrice);
  const conf = CONF_SAY[r.confirmationStatus];
  const exc = p.exception;
  const tone = p.locked ? 'lock' : exc ? (exc.tone === 'rose' ? 'stop' : 'wait') : !sh && conf.tone === 'stop' ? 'stop' : undefined;

  // The sentence in the stub: the problem first, else where the order stands.
  const say = exc
    ? exc.text
    : !sh && r.fulfillmentStatus === 'unfulfilled' && r.confirmationStatus !== 'confirmed'
      ? conf.text
      : null;
  const sayTone = exc ? (exc.tone === 'rose' ? 'nko-c-stop' : 'nko-c-wait') : conf.tone === 'stop' ? 'nko-c-stop' : conf.tone === 'wait' ? 'nko-c-wait' : 'nko-muted';

  let step: React.ReactNode;
  if (p.canBook) {
    step = p.locked ? (
      <>
        <Lock size={19} className="nko-muted shrink-0" />
        <span className="nko-grow text-[15px] font-semibold">
          {p.lockedName ? `${p.lockedName} is booking this` : 'Being booked right now'}
        </span>
        <CourierMark courier={p.courier} />
      </>
    ) : (
      <>
        {r.availableCouriers.length > 0 ? (
          <label className="nko-cpick nko-grow" title="Courier for this order">
            <CourierMark courier={p.courier} />
            <ChevronDown size={18} />
            <span className="nko-cut nko-muted font-semibold">{r.city ? `to ${r.city}` : 'Change'}</span>
            <select
              aria-label="Courier for this order"
              value={p.courier ?? ''}
              onChange={(e) => p.onCourier(e.target.value as CourierType)}
            >
              {r.availableCouriers.map((c) => (
                <option key={c} value={c}>
                  {COURIER_LABELS[c]}
                  {c === r.suggestedCourier ? ' (suggested)' : ''}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="nko-grow">
            <CourierMark courier={p.courier} />
          </span>
        )}
        <button type="button" className="nko-btn sm go" onClick={p.onBook} disabled={p.booking}>
          {p.booking ? <Loader2 size={17} className="animate-spin" /> : <Truck size={17} />}
          Book
        </button>
      </>
    );
  } else if (sh?.status === 'attempted') {
    step = (
      <>
        <CourierMark courier={sh.courierType} />
        <span className="nko-grow" />
        <button type="button" className="nko-btn sm go" onClick={p.onAdvice} disabled={p.actBusy}>
          <RotateCcw size={17} /> Answer the courier
        </button>
      </>
    );
  } else if (sh?.status === 'failed') {
    step = (
      <>
        <CourierMark courier={sh.courierType} />
        <span className="nko-grow" />
        <button type="button" className="nko-btn sm ink" onClick={p.onReceive} disabled={p.actBusy}>
          <ArchiveRestore size={17} /> Mark received
        </button>
      </>
    );
  } else if (sh?.trackingNumber) {
    step = (
      <>
        <CourierMark courier={sh.courierType} />
        <span className="nko-grow">
          <span className="nko-trk nko-cut">{sh.trackingNumber}</span>
          <span className="block text-[13px] nko-muted">{STATUS_LABELS[sh.status] ?? sh.status}</span>
        </span>
        {sh.trackingUrl ? (
          <button type="button" className="nko-btn sm" onClick={p.onTrack}>
            <ExternalLink size={16} /> Track
          </button>
        ) : null}
      </>
    );
  } else {
    step = (
      <>
        {sh ? <CourierMark courier={sh.courierType} /> : null}
        <span className="nko-grow text-[14px] font-semibold nko-muted">
          {r.archived
            ? 'Archived'
            : sh
              ? STATUS_LABELS[sh.status] ?? sh.status
              : r.fulfillmentStatus !== 'unfulfilled'
                ? `${(r.fulfillmentStatus ?? 'fulfilled').replace(/_/g, ' ')} outside CodesApp`
                : !r.suggestedCourier
                  ? 'No courier serves this city yet'
                  : ''}
        </span>
      </>
    );
  }

  return (
    <div
      data-slip=""
      data-nko="slip"
      data-tone={tone}
      data-picked={p.picked ? '' : undefined}
      onClick={p.onOpen}
    >
      <div className="nko-s1">
        <span className="nko-no">{r.orderName ?? '—'}</span>
        {r.storeLabel ? <span className="nko-cut text-[14px] nko-muted">{r.storeLabel}</span> : null}
        {(r.customerOrdersCount ?? 0) > 1 ? <span className="nko-tag">{r.customerOrdersCount} orders</span> : null}
        {age ? <span className={cn('nko-age', p.live && age.late && 'late')}>{age.label}</span> : <span className="nko-age" />}
        <span className="nko-pick">
          <input
            type="checkbox"
            checked={p.picked}
            onChange={() => undefined}
            onClick={(e) => p.onPick(e.shiftKey)}
            aria-label={`Select ${r.orderName ?? 'order'}`}
          />
        </span>
      </div>
      <div className="nko-s2">
        <CityCode city={r.city} />
        <span className="nko-grow">
          <span className="nko-name nko-cut">{r.customerName ?? '—'}</span>
          <span className="nko-place nko-cut">{[r.address, r.city].filter(Boolean).join(', ') || r.phone || '—'}</span>
        </span>
        <CollectBox amount={amount} mode={mode} />
      </div>
      <div className="nko-s3">
        <span className="nko-grow nko-cut">{r.itemsSummary || '—'}</span>
        {adv && isCod ? (
          <span className="nko-paid nko-c-move">after {p.money(r.advanceAmount ?? null)} advance</span>
        ) : !isCod ? (
          <span className="nko-paid nko-c-go">Paid</span>
        ) : null}
      </div>
      <MiniRoute {...st} />
      <div data-slip-stub="" className="flex items-center">
        <span className="nko-perf" aria-hidden />
        {say ? <span className={cn('nko-say', sayTone)}>{say}</span> : null}
        <div className="nko-stub-row">
          {step}
          {p.menu}
        </div>
        {exc?.action && !p.locked ? (
          <button type="button" className="nko-btn sm full" onClick={exc.action.run} disabled={p.actBusy}>
            {exc.action.label}
          </button>
        ) : null}
      </div>
    </div>
  );
}
