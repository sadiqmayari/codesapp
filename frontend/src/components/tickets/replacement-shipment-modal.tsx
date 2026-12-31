'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, ImagePlus, Loader2, PackageCheck, Plus, Search, Undo2, X } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { AnchoredPopover } from '@/components/ui/popover';
import { CityAutocomplete } from '@/components/ui/city-autocomplete';
import { CourierLogo, type CourierBrand } from '@/components/icons/brand-logo';
import { useToast } from '@/components/toast';
import { apiFetch, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  bookReplacementShipment,
  fillTicketTemplate,
  getTicketSettings,
  type BookedReplacement,
  type ReplacementContext,
  type ReplacementLineItem,
  type TicketSettings,
} from '@/lib/tickets';
import { FieldLabel, Segmented, Stepper, SummaryCard, SummaryRow, Thumb, WhatsAppPreview, fieldCls } from './form-parts';

type CodMode = 'free' | 'diff' | 'total' | 'custom';
type Kind = 'exchange' | 'resend';

/** A "missing" ticket is a plain re-ship; everything else defaults to a swap. */
const defaultKind = (ticketType: string | undefined): Kind => (ticketType === 'missing' ? 'resend' : 'exchange');

interface ProductVariant {
  variantId: string;
  productTitle: string;
  variantTitle: string;
  price: string;
  sku: string | null;
  image: string | null;
  available: boolean;
}

interface Line {
  key: string;
  title: string;
  variantTitle: string | null;
  variantId: string | null;
  quantity: number;
  price: number | null;
  image: string | null;
}

let lineSeq = 0;
const cleanVariant = (v: string | null | undefined) => (v && v !== 'Default Title' ? v : null);
const variantLine = (v: ProductVariant): Line => ({
  key: v.variantId || `p${++lineSeq}`,
  title: v.productTitle,
  variantTitle: cleanVariant(v.variantTitle),
  variantId: v.variantId,
  quantity: 1,
  price: Number.isFinite(Number(v.price)) ? Number(v.price) : null,
  image: v.image,
});
const fromContext = (items: ReplacementLineItem[]): Line[] =>
  items.map((i, idx) => ({
    key: i.variantId || `o${idx}`,
    title: i.title,
    variantTitle: cleanVariant(i.variantTitle),
    variantId: i.variantId,
    quantity: i.quantity,
    price: i.price,
    image: i.image ?? null,
  }));
const summarize = (items: Line[]) =>
  items.map((i) => `${i.quantity}x ${i.title}${i.variantTitle ? ` (${i.variantTitle})` : ''}`).join(', ');
const totalQty = (items: Line[]) => items.reduce((s, i) => s + i.quantity, 0);
const valueOf = (items: Line[]) => items.reduce((s, i) => s + (i.price ?? 0) * i.quantity, 0);

/** Inline pictures for the two kinds. */
export function MissingPic() {
  return (
    <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden>
      <rect x="6" y="14" width="36" height="26" rx="4" fill="#d6b48c" />
      <path d="M6 20h36" stroke="#a5784b" strokeWidth="2" />
      <circle cx="34" cy="12" r="9" fill="#12B76A" />
      <path d="M34 8v8M30 12h8" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}
export function SwapPic() {
  return (
    <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden>
      <rect x="3" y="18" width="18" height="16" rx="3" fill="#12B76A" />
      <rect x="27" y="18" width="18" height="16" rx="3" fill="#f59e0b" />
      <path d="M12 12h22l-4-4M36 40H14l4 4" stroke="#667085" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Book a parcel for a support ticket. Two kinds:
 *  - Missing item (re-ship): tick exactly what was missing → plain delivery.
 *  - Replacement (swap): Send new + Collect old in the same visit (courier
 *    Replacement order type; Trax needs the collect leg + accepts a photo).
 * Right side: parcel summary + the exact WhatsApp message the customer gets.
 */
export function ReplacementShipmentModal({
  ticketId,
  context,
  onClose,
  onBooked,
  initialKind,
}: {
  ticketId: number;
  context: ReplacementContext;
  onClose: () => void;
  onBooked: (r: BookedReplacement) => void;
  /** Open in this mode (the cockpit's two choice cards); default from the ticket type. */
  initialKind?: Kind;
}) {
  const toast = useToast();
  const { prefill, couriers, orderLineItems } = context;
  const orderLines = useMemo(() => fromContext(orderLineItems), [orderLineItems]);

  const firstServing = couriers.find((c) => c.serves)?.courierType;
  const defaultCourier =
    (context.suggested && couriers.some((c) => c.courierType === context.suggested) ? context.suggested : null) ??
    firstServing ??
    couriers[0]?.courierType ??
    '';

  const [kind, setKind] = useState<Kind>(() => initialKind ?? defaultKind(context.ticket.type));
  const [courierType, setCourierType] = useState(defaultCourier);
  // Missing mode: which order lines were missing (+ qty). One-line order → pre-ticked.
  const [missing, setMissing] = useState<Record<string, number>>(() =>
    orderLines.length === 1 ? { [orderLines[0].key]: orderLines[0].quantity } : {},
  );
  const [extra, setExtra] = useState<Line[]>([]);
  const [sentItems, setSentItems] = useState<Line[]>(() => orderLines);
  const [returnItems, setReturnItems] = useState<Line[]>(() => orderLines);
  const [name, setName] = useState(prefill.name);
  const [phone, setPhone] = useState(prefill.phone);
  const [email, setEmail] = useState(prefill.email);
  const [city, setCity] = useState(prefill.city);
  const [address1, setAddress1] = useState(prefill.address1);
  const [address2, setAddress2] = useState(prefill.address2);
  const [returnImage, setReturnImage] = useState<File | null>(null);
  const [imgPreview, setImgPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [codMode, setCodMode] = useState<CodMode>('free');
  const [customCod, setCustomCod] = useState('');
  const [busy, setBusy] = useState(false);
  const [booked, setBooked] = useState<BookedReplacement | null>(null);
  const [settings, setSettings] = useState<TicketSettings | null>(null);
  // Synchronous guard: a fast double-click fires twice before `busy` re-renders.
  const submitting = useRef(false);

  useEffect(() => {
    getTicketSettings().then(setSettings).catch(() => undefined);
  }, []);
  useEffect(
    () => () => {
      if (imgPreview) URL.revokeObjectURL(imgPreview);
    },
    [imgPreview],
  );

  const isExchange = kind === 'exchange';
  const isTrax = courierType === 'trax';
  const selected = couriers.find((c) => c.courierType === courierType);
  const cur = prefill.currency || 'PKR';

  // What actually ships.
  const sending: Line[] = isExchange
    ? sentItems
    : [
        ...orderLines.filter((l) => missing[l.key]).map((l) => ({ ...l, quantity: missing[l.key] })),
        ...extra,
      ];
  const collecting = isExchange ? returnItems : [];

  const priceDiff = Math.max(0, Math.round(valueOf(sentItems) - (prefill.orderTotal ?? 0)));
  const codAmount = useMemo(() => {
    if (codMode === 'free') return 0;
    if (codMode === 'diff') return priceDiff;
    if (codMode === 'total') return prefill.orderTotal ?? 0;
    const n = Number(customCod);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }, [codMode, customCod, prefill.orderTotal, priceDiff]);

  // City coverage is only known for the order's own city (server check); a
  // changed city is re-checked by the server at booking.
  const cityChanged = city.trim().toLowerCase() !== (prefill.city || '').trim().toLowerCase();
  const servesCity = !!selected && (selected.serves || cityChanged);

  const reason = (() => {
    if (!couriers.length) return 'Connect a courier in Settings → Couriers first';
    if (!sending.length) return isExchange ? 'Add the item you are sending' : 'Tick at least one missing item';
    if (isExchange && isTrax && !collecting.length) return 'Trax needs the item the rider must collect';
    if (!servesCity) return `${selected?.label ?? 'This courier'} does not serve ${city || 'this city'}`;
    if (!name.trim() || !phone.trim()) return 'Add the customer name and phone';
    if (!city.trim() || !address1.trim()) return 'Add the city and address';
    if (codMode === 'custom' && !customCod.trim()) return 'Enter the cash to collect';
    return null;
  })();

  const pickImage = (f: File | null) => {
    if (imgPreview) URL.revokeObjectURL(imgPreview);
    if (f && /^image\/(png|jpe?g)$/i.test(f.type)) {
      setReturnImage(f);
      setImgPreview(URL.createObjectURL(f));
    } else if (f) {
      toast.error('Use a PNG or JPEG image.');
    } else {
      setReturnImage(null);
      setImgPreview(null);
    }
  };

  const submit = async () => {
    if (reason || submitting.current || booked) return;
    submitting.current = true;
    setBusy(true);
    try {
      const { shipment } = await bookReplacementShipment({
        ticketId,
        courierType,
        kind,
        name: name.trim(),
        phone: phone.trim(),
        city: city.trim(),
        address1: address1.trim(),
        address2: address2.trim() || undefined,
        contents: summarize(sending) || 'Replacement item',
        sentQuantity: totalQty(sending) || 1,
        sentItems: sending
          .filter((i) => i.variantId && i.quantity > 0)
          .map((i) => ({ variantId: i.variantId as string, quantity: i.quantity })),
        codAmount,
        email: email.trim() || undefined,
        returnItemDescription: isExchange && collecting.length ? summarize(collecting) : undefined,
        returnItemQuantity: isExchange ? totalQty(collecting) || undefined : undefined,
        returnItemVariantId: isExchange ? collecting.find((i) => i.variantId)?.variantId ?? undefined : undefined,
        returnImage: isExchange ? returnImage : null,
      });
      setBooked(shipment);
      toast.success(
        `${isExchange ? 'Replacement' : 'Re-ship'} booked${shipment.trackingNumber ? ` — CN ${shipment.trackingNumber}` : ''}`,
      );
      onBooked(shipment);
      setTimeout(onClose, 1500);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Booking failed — try again.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const preview = settings
    ? fillTicketTemplate(isExchange ? settings.replacementText : settings.resendText, {
        courier: selected?.label ?? 'Courier',
        tracking: booked?.trackingNumber ?? '(added when booked)',
        tracking_url: booked?.trackingUrl ?? '',
        ticket_number: context.ticket.ticketNumber,
        order: context.ticket.linkedOrderName,
      })
    : '';
  const orderRef = `${context.ticket.linkedOrderName || `TICKET-${context.ticket.ticketNumber}`}-R${context.replacements.length + 1}`;

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={isExchange ? 'Replacement parcel' : 'Re-ship missing item'}
      footer={
        <div className="flex w-full flex-wrap items-center gap-3" data-nkx-formfoot="">
          <span className="min-w-[180px] flex-1 text-sm">
            {reason ? <span className="font-semibold text-rose-600">{reason}</span> : <span className="text-muted">One parcel only — a second click is ignored.</span>}
          </span>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {booked ? 'Close' : 'Cancel'}
          </Button>
          <Button onClick={submit} disabled={!!reason || !!booked} loading={busy}>
            {booked ? 'Booked' : `Book ${isExchange ? 'replacement' : 're-ship'} on ${selected?.label ?? 'courier'}`}
          </Button>
        </div>
      }
    >
      <div className="grid md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]" data-nkx-form="">
        <div className="grid content-start gap-5 p-5">
          <p className="-mt-2 text-sm text-muted">
            {context.ticket.ticketNumber} · {context.ticket.linkedOrderName || 'no order linked'}
          </p>

          {couriers.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-3 text-sm text-amber-800">
              <AlertTriangle size={16} /> No courier is connected. Add one in Settings → Couriers first.
            </div>
          ) : (
            <>
              {/* Kind */}
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Parcel type">
                {(
                  [
                    ['resend', 'Missing item', 'Re-ship only · nothing to collect', <MissingPic key="m" />],
                    ['exchange', 'Replacement', 'Deliver new + collect old, same visit', <SwapPic key="s" />],
                  ] as const
                ).map(([k, title, sub, pic]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={kind === k}
                    onClick={() => setKind(k)}
                    disabled={!!booked}
                    className={cn(
                      'flex items-center gap-3 rounded-xl border-[1.5px] p-3 text-left transition',
                      kind === k ? 'border-brand-600 bg-brand-50' : 'border-line bg-surface hover:border-muted/40',
                    )}
                  >
                    {pic}
                    <span>
                      <span className={cn('block text-sm font-bold', kind === k ? 'text-brand-800' : 'text-ink')}>{title}</span>
                      <span className="text-xs text-muted">{sub}</span>
                    </span>
                  </button>
                ))}
              </div>

              {/* Items */}
              {isExchange ? (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
                  <ItemsLeg accent="send" label="Send new" items={sentItems} setItems={setSentItems} />
                  <ItemsLeg
                    accent="take"
                    label="Collect old"
                    items={returnItems}
                    setItems={setReturnItems}
                    required={isTrax}
                    sameAs={sentItems}
                  >
                    <input ref={fileRef} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => pickImage(e.target.files?.[0] ?? null)} />
                    {imgPreview ? (
                      <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-surface p-1.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imgPreview} alt="Item to collect" className="h-9 w-9 rounded object-cover" />
                        <span className="flex-1 truncate text-xs text-muted">{returnImage?.name}</span>
                        <button
                          type="button"
                          onClick={() => {
                            pickImage(null);
                            if (fileRef.current) fileRef.current.value = '';
                          }}
                          className="p-1 text-muted hover:text-rose-600"
                          aria-label="Remove photo"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="flex w-full items-center gap-2 rounded-lg border border-dashed border-amber-400 px-2.5 py-2 text-left text-xs text-amber-800"
                      >
                        <ImagePlus size={14} /> Photo of the item to collect · auto from Shopify if empty
                      </button>
                    )}
                  </ItemsLeg>
                </div>
              ) : (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-line p-3">
                  <FieldLabel required>Tick what was missing{context.ticket.linkedOrderName ? ` from ${context.ticket.linkedOrderName}` : ''}</FieldLabel>
                  {orderLines.length === 0 && <p className="text-sm text-muted">No items on record for this order — search below.</p>}
                  {orderLines.map((l) => {
                    const on = missing[l.key] != null;
                    return (
                      <div key={l.key} className={cn('flex items-center gap-3 rounded-lg border border-line bg-surface px-2.5 py-2', !on && 'opacity-60')}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() =>
                            setMissing((m) => {
                              const n = { ...m };
                              if (on) delete n[l.key];
                              else n[l.key] = l.quantity;
                              return n;
                            })
                          }
                          className="h-5 w-5 shrink-0 accent-brand-600"
                          aria-label={`Missing: ${l.title}`}
                        />
                        <Thumb src={l.image} title={l.title} size={36} />
                        <span className="min-w-0 flex-1 text-sm">
                          <span className="line-clamp-2 break-words font-semibold text-ink">{l.title}</span>
                          {l.variantTitle && <span className="block truncate text-xs text-muted">{l.variantTitle}</span>}
                        </span>
                        {on && (
                          <Stepper
                            label={l.title}
                            value={missing[l.key]}
                            onChange={(n) => setMissing((m) => ({ ...m, [l.key]: Math.max(1, n) }))}
                          />
                        )}
                      </div>
                    );
                  })}
                  {extra.map((l) => (
                    <div key={l.key} className="flex items-center gap-3 rounded-lg border border-line bg-surface px-2.5 py-2">
                      <Thumb src={l.image} title={l.title} size={36} />
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="line-clamp-2 break-words font-semibold text-ink">{l.title}</span>
                        {l.variantTitle && <span className="block truncate text-xs text-muted">{l.variantTitle}</span>}
                      </span>
                      <Stepper
                        label={l.title}
                        min={0}
                        value={l.quantity}
                        onChange={(n) =>
                          setExtra((cur2) => cur2.map((x) => (x.key === l.key ? { ...x, quantity: n } : x)).filter((x) => x.quantity > 0))
                        }
                      />
                    </div>
                  ))}
                  <ProductSearch
                    placeholder="Something else? Search products…"
                    onPick={(v) =>
                      setExtra((cur2) => {
                        const i = cur2.findIndex((x) => x.variantId === v.variantId);
                        return i >= 0 ? cur2.map((x, idx) => (idx === i ? { ...x, quantity: x.quantity + 1 } : x)) : [...cur2, variantLine(v)];
                      })
                    }
                  />
                </div>
              )}

              {/* Courier */}
              <div>
                <FieldLabel hint={prefill.city ? `for ${prefill.city}` : undefined}>Courier</FieldLabel>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {couriers.map((c) => {
                    const on = courierType === c.courierType;
                    return (
                      <button
                        key={c.courierType}
                        type="button"
                        onClick={() => setCourierType(c.courierType)}
                        aria-pressed={on}
                        className={cn(
                          'grid gap-1.5 rounded-xl border p-2.5 text-left transition',
                          on ? 'border-brand-600 bg-brand-50' : 'border-line bg-surface hover:border-muted/40',
                        )}
                      >
                        <CourierLogo courier={c.courierType as CourierBrand} size="xs" />
                        <span className="flex flex-wrap gap-1">
                          {c.serves ? (
                            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">Serves {prefill.city || 'city'}</span>
                          ) : (
                            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">Not in {prefill.city || 'city'}</span>
                          )}
                          {context.suggested === c.courierType && (
                            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">Suggested</span>
                          )}
                        </span>
                        <span className="text-xs text-muted">{isExchange ? 'Replacement order (deliver + collect)' : 'Normal delivery'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Deliver to */}
              <div>
                <FieldLabel>Deliver to</FieldLabel>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input className={fieldCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Name" />
                  <input className={fieldCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" aria-label="Phone" inputMode="tel" />
                  <CityAutocomplete value={city} onChange={setCity} invalid={!servesCity} placeholder="City" />
                  <input className={fieldCls} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (optional)" aria-label="Email" />
                </div>
                <div className="mt-2 grid gap-2">
                  <input className={fieldCls} value={address1} onChange={(e) => setAddress1(e.target.value)} placeholder="Street address" aria-label="Address" />
                  <input className={fieldCls} value={address2} onChange={(e) => setAddress2(e.target.value)} placeholder="Landmark / address line 2 (optional)" aria-label="Address line 2" />
                </div>
              </div>

              {/* COD */}
              <div>
                <FieldLabel>Cash to collect</FieldLabel>
                <Segmented
                  label="Cash to collect"
                  value={codMode}
                  onChange={setCodMode}
                  options={[
                    { value: 'free', label: `Free · ${cur} 0` },
                    ...(isExchange && priceDiff > 0
                      ? [{ value: 'diff' as const, label: `Price difference · ${cur} ${priceDiff.toLocaleString()}` }]
                      : []),
                    { value: 'total', label: `Order total${prefill.orderTotal != null ? ` · ${cur} ${prefill.orderTotal.toLocaleString()}` : ''}`, disabled: prefill.orderTotal == null },
                    { value: 'custom', label: 'Custom' },
                  ]}
                />
                {codMode === 'custom' && (
                  <input
                    className={cn(fieldCls, 'mt-2')}
                    type="number"
                    min={0}
                    value={customCod}
                    onChange={(e) => setCustomCod(e.target.value)}
                    placeholder={`Amount in ${cur}`}
                    aria-label="Custom cash to collect"
                  />
                )}
              </div>
            </>
          )}
        </div>

        {/* Side: parcel summary + customer message */}
        <div className="grid content-start gap-4 border-line bg-sunken/60 p-5 max-md:border-t md:border-l">
          <div>
            <FieldLabel>Parcel summary</FieldLabel>
            <SummaryCard>
              <SummaryRow label="Type">{isExchange ? 'Replacement (swap)' : 'Re-ship'}</SummaryRow>
              <SummaryRow label="Courier">{selected?.label ?? '—'}</SummaryRow>
              <SummaryRow label="Sending">{sending.length ? summarize(sending) : '—'}</SummaryRow>
              {isExchange && <SummaryRow label="Collecting">{collecting.length ? summarize(collecting) : '—'}</SummaryRow>}
              <SummaryRow label="Cash to collect">
                {cur} {codAmount.toLocaleString()}
              </SummaryRow>
              <SummaryRow label="Reference">{orderRef}</SummaryRow>
              <SummaryRow label="Ticket after booking">{isExchange ? 'Replacement shipped' : 'Re-shipped missing item'}</SummaryRow>
            </SummaryCard>
          </div>
          <div>
            <FieldLabel>Customer gets</FieldLabel>
            <WhatsAppPreview text={preview || 'Loading…'} />
          </div>
          {booked && (
            <div className="flex items-center gap-2 rounded-xl bg-brand-50 p-3 text-sm font-semibold text-brand-800">
              <CheckCircle2 size={16} /> Booked{booked.trackingNumber ? ` · CN ${booked.trackingNumber}` : ''}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Debounced Shopify product search with a portalled results list. */
function ProductSearch({ placeholder, onPick }: { placeholder: string; onPick: (v: ProductVariant) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProductVariant[]>([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  const run = useCallback(async (q: string) => {
    const my = ++seq.current;
    if (!q.trim()) {
      setResults([]);
      return;
    }
    setSearching(true);
    try {
      const res = await apiFetch<ProductVariant[]>('/shopify/products', { params: { query: q } });
      if (my === seq.current) setResults(Array.isArray(res) ? res : []);
    } catch {
      if (my === seq.current) setResults([]);
    } finally {
      if (my === seq.current) setSearching(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => run(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query, run]);

  return (
    <div>
      <div ref={boxRef} className="flex items-center gap-2 rounded-lg border border-dashed border-line bg-surface px-2.5 py-2">
        <Search size={14} className="text-muted" />
        <input
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted"
          aria-label={placeholder}
        />
        {searching && <Loader2 size={13} className="animate-spin text-muted" />}
      </div>
      <AnchoredPopover open={open && results.length > 0} onClose={() => setOpen(false)} anchorRef={boxRef} align="start" gap={4} className="rounded-lg border border-line bg-surface shadow-lg">
        <div className="max-h-56 overflow-y-auto" style={{ width: boxRef.current?.offsetWidth }}>
          {results.map((v) => (
            <button
              key={v.variantId}
              type="button"
              onClick={() => {
                onPick(v);
                setQuery('');
                setResults([]);
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-sm hover:bg-sunken"
            >
              <Thumb src={v.image} title={v.productTitle} size={28} />
              <span className="min-w-0 flex-1 truncate">
                {v.productTitle}
                {cleanVariant(v.variantTitle) ? <span className="text-muted"> — {v.variantTitle}</span> : null}
              </span>
              <span className="shrink-0 text-xs text-muted">{v.price}</span>
              <Plus size={13} className="shrink-0 text-brand-600" />
            </button>
          ))}
        </div>
      </AnchoredPopover>
    </div>
  );
}

/** One lane of a swap: rows with qty steppers + product search (+ "Same as sending"). */
function ItemsLeg({
  accent,
  label,
  items,
  setItems,
  required,
  sameAs,
  children,
}: {
  accent: 'send' | 'take';
  label: string;
  items: Line[];
  setItems: React.Dispatch<React.SetStateAction<Line[]>>;
  required?: boolean;
  sameAs?: Line[];
  children?: React.ReactNode;
}) {
  const isTake = accent === 'take';
  const bump = (key: string, n: number) =>
    setItems((cur) => cur.map((i) => (i.key === key ? { ...i, quantity: n } : i)).filter((i) => i.quantity > 0));
  return (
    <div
      className={cn(
        'grid grid-cols-[minmax(0,1fr)] content-start gap-2 rounded-xl border p-3',
        isTake ? 'border-amber-200 bg-amber-50/60 dark:border-amber-900' : 'border-line',
      )}
    >
      <div className={cn('flex flex-wrap items-center gap-1.5 text-xs font-bold', isTake ? 'text-amber-800' : 'text-brand-700')}>
        {isTake ? <Undo2 size={14} /> : <PackageCheck size={14} />} {label}
        {isTake && (required ? <span className="text-rose-600">* Trax</span> : <span className="font-semibold text-muted">(optional)</span>)}
        {sameAs && sameAs.length > 0 && (
          <button
            type="button"
            onClick={() => setItems(sameAs.map((i) => ({ ...i, key: `t-${i.key}` })))}
            className="ml-auto inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-ink"
          >
            <Copy size={11} /> Same as sending
          </button>
        )}
      </div>
      {items.map((it) => (
        <div key={it.key} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-2 py-1.5">
          <Thumb src={it.image} title={it.title} size={32} />
          <span className="min-w-[110px] flex-1 text-sm">
            <span className="line-clamp-2 break-words font-semibold text-ink">{it.title}</span>
            {it.variantTitle && <span className="block truncate text-xs text-muted">{it.variantTitle}</span>}
          </span>
          {/* Wraps under the name when the lane is too narrow for both. */}
          <span className="ml-auto">
            <Stepper label={it.title} min={0} value={it.quantity} onChange={(n) => bump(it.key, n)} />
          </span>
        </div>
      ))}
      {items.length === 0 && (
        <p className={cn('text-xs', required ? 'font-semibold text-rose-600' : 'text-muted')}>
          {required ? 'Add the item the rider must collect.' : isTake ? 'Nothing to collect yet.' : 'Add what you are sending.'}
        </p>
      )}
      <ProductSearch
        placeholder={isTake ? 'Search the item to collect…' : 'Search to swap size / colour…'}
        onPick={(v) =>
          setItems((cur) => {
            const i = cur.findIndex((x) => x.variantId === v.variantId);
            return i >= 0 ? cur.map((x, idx) => (idx === i ? { ...x, quantity: x.quantity + 1 } : x)) : [...cur, variantLine(v)];
          })
        }
      />
      {children}
    </div>
  );
}
