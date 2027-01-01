'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Minus, Package, Plus, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/toast';
import { cardMoney, isBroken, unitsLeft, type Card, type Disc } from '@/lib/order-edit';
import type { ItemEdit, ProductHit, ShippingRate } from './use-item-edit';

/** Items tab of "Edit order": search on top, one card per product or bundle. */

const field = 'rounded-lg border border-line bg-surface text-ink outline-none focus:border-brand-600';
const link = 'min-h-[40px] px-1 text-sm font-semibold underline underline-offset-4 decoration-1';

export function fmtNum(n: number) {
  const r = Math.round(n * 100) / 100;
  return r.toLocaleString('en-US', { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 });
}

function Pic({ src, size = 'h-12 w-12' }: { src: string | null; size?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className={cn(size, 'shrink-0 rounded-lg object-cover')} />
  ) : (
    <span className={cn(size, 'grid shrink-0 place-items-center rounded-lg bg-sunken text-muted')}>
      <Package size={18} />
    </span>
  );
}

function Tag({ tone, children }: { tone: 'bundle' | 'new'; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'ml-1.5 inline-block rounded-md px-1.5 py-px align-[1px] text-xs font-bold',
        tone === 'new' ? 'bg-brand-50 text-brand-700' : 'bg-violet-50 text-violet-700 dark:bg-violet-900/40 dark:text-violet-200',
      )}
    >
      {children}
    </span>
  );
}

function Stepper({
  value,
  label,
  onStep,
  onType,
  minusOff,
  plusOff,
}: {
  value: number;
  label: string;
  onStep: (by: 1 | -1) => void;
  onType?: (n: number) => void;
  minusOff?: boolean;
  plusOff?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const btn = 'grid h-11 w-11 place-items-center text-ink hover:bg-sunken disabled:opacity-30';
  return (
    <div className="inline-flex w-max items-center overflow-hidden rounded-lg border border-line bg-surface">
      <button type="button" data-no-press className={btn} disabled={minusOff} onClick={() => onStep(-1)} aria-label={`One less ${label}`}>
        <Minus size={16} />
      </button>
      <input
        value={text ?? String(value)}
        readOnly={!onType}
        tabIndex={onType ? undefined : -1}
        inputMode="numeric"
        aria-label={`Quantity of ${label}`}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, '').slice(0, 3);
          setText(t);
          // An empty box waits for a number; it never removes the item.
          if (Number(t) > 0) onType?.(Number(t));
        }}
        onBlur={() => setText(null)}
        className="h-11 w-11 border-x border-line bg-transparent text-center text-base font-bold text-ink outline-none"
      />
      <button type="button" data-no-press className={btn} disabled={plusOff} onClick={() => onStep(1)} aria-label={`One more ${label}`}>
        <Plus size={16} />
      </button>
    </div>
  );
}

function DiscountBox({
  disc,
  scope,
  off,
  currency,
  onChange,
}: {
  disc: Disc;
  scope: string;
  off: number;
  currency: string;
  onChange: (d: Disc) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <input
        value={disc.value}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d.]/g, '');
          onChange({ ...disc, value: disc.type === 'percentage' && parseFloat(t) > 100 ? '100' : t });
        }}
        placeholder="0"
        inputMode="decimal"
        aria-label={`Discount ${scope}`}
        className={cn(field, 'h-11 w-24 px-3 text-right text-base')}
      />
      <div className="inline-flex overflow-hidden rounded-lg border border-line">
        {(['fixed', 'percentage'] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={disc.type === t}
            onClick={() => onChange({ value: t === 'percentage' && parseFloat(disc.value) > 100 ? '100' : disc.value, type: t })}
            className={cn('h-[42px] min-w-[48px] px-3 font-bold', disc.type === t ? 'bg-navy text-white' : 'bg-surface text-ink')}
          >
            {t === 'fixed' ? currency : '%'}
          </button>
        ))}
      </div>
      <span className="text-ink">{scope}</span>
      {off > 0 && <b className="text-brand-700">− {fmtNum(off)}</b>}
    </div>
  );
}

function ItemCard({ c, edit, currency }: { c: Card; edit: ItemEdit; currency: string }) {
  const toast = useToast();
  const [openParts, setOpenParts] = useState(false);
  const [openDisc, setOpenDisc] = useState(false);
  const m = cardMoney(c);
  const problem = edit.problems[c.id];
  const broken = isBroken(c);

  const removeIt = () => {
    const at = edit.cards.findIndex((x) => x.id === c.id);
    edit.remove(c.id);
    if (c.isNew) toast.success(`${c.title} removed`, { action: { label: 'Undo', onClick: () => edit.putBack(c, at) } });
  };

  if (c.quantity === 0)
    return (
      <div className="flex items-center gap-3 rounded-xl border-2 border-dashed border-line px-3 py-1">
        <s className="min-w-0 flex-1 text-sm text-muted">{c.title}</s>
        <button type="button" className={cn(link, 'text-brand-700')} onClick={() => edit.restore(c.id)}>
          Put back
        </button>
      </div>
    );

  return (
    <div
      data-edit-card={problem ? 'problem' : 'ok'}
      className={cn('rounded-xl border-2 bg-surface p-3', problem ? 'border-red-500' : c.isNew ? 'border-brand-500' : 'border-line')}
    >
      <div className="grid grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[48px_minmax(0,1fr)_auto_96px]">
        <Pic src={c.image} />
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <p className="break-words text-[15px] font-bold leading-tight text-ink">
            {c.title}
            {c.parts && <Tag tone="bundle">Bundle</Tag>}
            {c.isNew && <Tag tone="new">New</Tag>}
          </p>
          <p className="mt-0.5 text-sm text-muted">
            {c.variantTitle ? `${c.variantTitle} · ` : ''}
            {broken ? 'Bundle changed' : `${c.quantity} × ${fmtNum(c.unit)}`}
          </p>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Stepper
            value={c.quantity}
            label={c.title}
            onStep={(by) => (by < 0 && c.quantity === 1 ? removeIt() : edit.setQuantity(c.id, c.quantity + by))}
            onType={(n) => edit.setQuantity(c.id, n)}
          />
        </div>
        <div className="text-right tabular-nums">
          {m.gross - m.net > 0.009 && <s className="block text-sm text-muted">{fmtNum(m.gross)}</s>}
          <b className="nf-code text-lg leading-none text-ink">{fmtNum(m.net)}</b>
        </div>
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-x-4 sm:justify-end sm:pl-[60px]">
        {c.parts && (
          <>
            <span className="basis-full text-sm text-muted sm:flex-1 sm:basis-0">
              Includes{' '}
              {c.parts
                .filter((p) => unitsLeft(c, p) > 0)
                .map((p) => `${unitsLeft(c, p)} × ${p.title}`)
                .join(', ')}
            </span>
            <button type="button" className={cn(link, 'text-brand-700')} aria-expanded={openParts} onClick={() => setOpenParts(!openParts)}>
              {openParts ? 'Hide items' : 'Take an item out'}
            </button>
          </>
        )}
        <button type="button" className={cn(link, 'text-brand-700')} aria-expanded={openDisc} onClick={() => setOpenDisc(!openDisc)}>
          {openDisc ? 'Hide discount' : m.discount > 0 ? 'Change discount' : 'Discount'}
        </button>
        <button type="button" className={cn(link, 'text-red-700')} onClick={removeIt}>
          Remove
        </button>
      </div>

      {c.parts && (openParts || broken) && (
        <div className="mt-2 rounded-lg bg-sunken p-3">
          {c.parts.map((p) => {
            const left = unitsLeft(c, p);
            return (
              <div key={p.variantId} className="flex items-center gap-3 py-1">
                <span className="min-w-0 flex-1 text-sm font-semibold text-ink">
                  {p.title}
                  <small className="block text-xs font-normal text-muted">Shop price {fmtNum(p.price)}</small>
                </span>
                <Stepper
                  value={left}
                  label={p.title}
                  minusOff={left < 1}
                  plusOff={left >= p.qty * c.quantity}
                  onStep={(by) => edit.takeOut(c.id, p.variantId, by < 0 ? 1 : -1)}
                />
              </div>
            );
          })}
          {broken ? (
            <>
              <p className="mt-2 text-sm font-bold text-ink">The bundle is no longer complete. What should the customer pay?</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ['bundle', 'Keep the bundle price', 'Only the items taken out come off'],
                    ['shop', 'Use shop prices', 'Leftover single items go to full price'],
                  ] as const
                ).map(([k, title, hint]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={c.keep === k}
                    onClick={() => edit.setKeep(c.id, k)}
                    className={cn('rounded-lg border-2 bg-surface px-3 py-2 text-left text-sm', c.keep === k ? 'border-brand-600' : 'border-line')}
                  >
                    <b className="block text-ink">
                      {title}: {fmtNum(cardMoney({ ...c, keep: k }).gross)}
                    </b>
                    <span className="text-xs text-muted">{hint}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-1 text-xs text-muted">Want one bundle less? Use − at the top instead.</p>
          )}
        </div>
      )}

      {openDisc && (
        <div className="mt-2 rounded-lg bg-sunken p-3">
          <DiscountBox
            disc={c.disc ?? { value: m.discount > 0 ? String(m.discount) : '', type: 'fixed' }}
            scope={c.parts ? 'off this bundle line' : 'off this whole line'}
            off={m.discount}
            currency={currency}
            onChange={(d) => edit.setDisc(c.id, d)}
          />
          {m.locked > 0 && (
            <p className="mt-2 text-xs text-muted">
              A coupon or whole-order discount of {fmtNum(m.locked)} stays on this item. Change it in {edit.platform}.
            </p>
          )}
        </div>
      )}

      {problem && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
          <span className="min-w-[180px] flex-1">{problem.text}</span>
          {problem.fix?.clearDiscount ? (
            <button type="button" className="h-10 rounded-lg border border-red-200 bg-surface px-3" onClick={() => edit.setDisc(c.id, { value: '', type: 'fixed' })}>
              Remove discount
            </button>
          ) : problem.fix?.quantity ? (
            <button type="button" className="h-10 rounded-lg border border-red-200 bg-surface px-3" onClick={() => edit.setQuantity(c.id, problem.fix!.quantity!)}>
              Change to {problem.fix.quantity}
            </button>
          ) : (
            <button type="button" className="h-10 rounded-lg border border-red-200 bg-surface px-3" onClick={() => edit.restore(c.id)}>
              {c.isNew ? 'Take it off' : 'Undo this change'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function AddProduct({ edit, currency }: { edit: ItemEdit; currency: string }) {
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<ProductHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { search } = edit;

  useEffect(() => {
    // Keyboard users start inside the form; phones keep the keyboard closed.
    if (window.matchMedia('(pointer: fine)').matches) input.current?.focus();
  }, []);
  useEffect(() => {
    if (!q.trim()) {
      setHits(null);
      setBusy(false);
      return;
    }
    let live = true;
    setBusy(true);
    setFailed(false);
    const t = setTimeout(() => {
      search(q)
        .then((r) => live && setHits(r))
        .catch(() => {
          if (!live) return;
          setHits([]);
          setFailed(true);
        })
        .finally(() => live && setBusy(false));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, search]);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setQ('');
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, []);

  return (
    <div ref={box} className="relative">
      <Search className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-muted" />
      <input
        ref={input}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && q) {
            e.nativeEvent.stopPropagation();
            setQ('');
          }
        }}
        placeholder="Add a product or bundle"
        aria-label="Add a product or bundle"
        autoComplete="off"
        className={cn(field, 'h-12 w-full border-2 pl-11 pr-10 text-base')}
      />
      {busy && <Loader2 className="absolute right-3.5 top-3.5 h-5 w-5 animate-spin text-muted" />}
      {hits && q.trim() && (
        <div className="absolute inset-x-0 top-[54px] z-20 max-h-80 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-xl">
          {hits.length === 0 && (
            <p className="px-3 py-3 text-sm text-muted">
              {failed ? 'Could not search the store. Please try again.' : 'No product matches. Try one word of the name or the SKU.'}
            </p>
          )}
          {hits.map((v) => (
            <button
              key={v.variantId}
              type="button"
              disabled={!v.available}
              onClick={async () => {
                setQ('');
                await edit.add(v);
                toast.success(`${v.productTitle} added`);
                input.current?.focus({ preventScroll: true });
              }}
              className="flex min-h-[60px] w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-sunken disabled:opacity-50"
            >
              <Pic src={v.image} size="h-11 w-11" />
              <span className="min-w-0 flex-1 text-sm">
                <b className="text-ink">{v.productTitle}</b>
                {v.isBundle && <Tag tone="bundle">Bundle</Tag>}
                <small className="block text-xs text-muted">
                  {[
                    v.variantTitle && v.variantTitle !== 'Default Title' ? v.variantTitle : null,
                    !v.available ? 'Out of stock' : v.stock == null ? null : v.stock <= 0 ? 'Can be sold at 0' : `${v.stock} in stock`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              <b className="whitespace-nowrap text-sm text-ink">
                {currency} {fmtNum(Number(v.price) || 0)}
              </b>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Delivery({ edit, currency }: { edit: ItemEdit; currency: string }) {
  const [open, setOpen] = useState(false);
  const [rates, setRates] = useState<ShippingRate[] | null>(null);
  const [failed, setFailed] = useState(false);
  const charged = edit.order?.shipping && edit.order.shipping.amount > 0 ? edit.order.shipping : null;
  const show = () => {
    setOpen(!open);
    if (open || rates) return;
    setFailed(false);
    edit.rates().then(setRates).catch(() => {
      setRates([]);
      setFailed(true);
    });
  };
  const options = [{ title: 'Free', amount: 0 }, ...(rates ?? []).map((r) => ({ title: r.title, amount: parseFloat(r.amount) || 0 })).filter((r) => r.amount > 0)];
  return (
    <div className="rounded-xl border border-line bg-surface px-3.5 py-1.5">
      <div className="flex min-h-[42px] items-center gap-3 text-sm">
        <span className="flex-1 font-semibold text-ink">Delivery</span>
        <b className="text-ink">{charged ? `${currency} ${fmtNum(charged.amount)}` : edit.shipping ? `${currency} ${fmtNum(edit.shipping.amount)}` : 'Free'}</b>
        {charged ? (
          // Shopify can't change a charge that is already on the order.
          <span className="text-xs text-muted">change in {edit.platform}</span>
        ) : (
          <button type="button" className={cn(link, 'text-brand-700')} onClick={show} aria-expanded={open}>
            {open ? 'Hide' : 'Change'}
          </button>
        )}
      </div>
      {open && !charged && (
        <div className="mb-2 grid gap-2 sm:grid-cols-2">
          {options.map((o) => {
            const on = (edit.shipping?.amount ?? 0) === o.amount && (o.amount === 0 || edit.shipping?.title === o.title);
            return (
              <button
                key={`${o.title}-${o.amount}`}
                type="button"
                aria-pressed={on}
                onClick={() => edit.setShipping(o.amount > 0 ? o : null)}
                className={cn('min-h-[44px] rounded-lg border-2 px-3 py-2 text-left text-sm font-semibold text-ink', on ? 'border-brand-600' : 'border-line')}
              >
                {o.title}
                {o.amount > 0 && ` · ${currency} ${fmtNum(o.amount)}`}
              </button>
            );
          })}
          {!rates && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 size={14} className="animate-spin" /> Loading delivery prices</p>}
          {rates && options.length === 1 && (
            <p className="self-center text-sm text-muted">{failed ? 'Could not load delivery prices.' : 'The store has no paid delivery for this address.'}</p>
          )}
        </div>
      )}
    </div>
  );
}

export function ItemsTab({ edit, currency, prepaid }: { edit: ItemEdit; currency: string; prepaid: boolean }) {
  const [openDisc, setOpenDisc] = useState(false);
  if (edit.loading)
    return (
      <div className="grid place-items-center py-16 text-muted">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  if (edit.loadError)
    return (
      <div className="space-y-3 rounded-xl bg-red-50 p-4 text-sm text-red-700">
        <p>{edit.loadError}</p>
        <button type="button" onClick={() => void edit.load()} className="h-10 rounded-lg border border-red-200 bg-surface px-3 font-semibold">
          Try again
        </button>
      </div>
    );
  if (!edit.canEdit)
    return <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{edit.order?.blockedReason ?? 'This order can no longer be edited.'}</div>;

  return (
    <div className="space-y-2.5">
      {prepaid && (
        <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">
          This order is already paid. A new total leaves a balance or a refund to settle in {edit.platform}.
        </p>
      )}
      <AddProduct edit={edit} currency={currency} />
      {edit.cards.length === 0 && <p className="py-4 text-sm text-muted">No items on this order.</p>}
      {edit.cards.map((c) => (
        <ItemCard key={c.id} c={c} edit={edit} currency={currency} />
      ))}
      <div className="rounded-xl border border-line bg-surface px-3.5 py-1.5">
        <div className="flex min-h-[42px] items-center gap-3 text-sm">
          <span className="flex-1 font-semibold text-ink">Discount on the whole order</span>
          {edit.orderDiscount > 0 && <b className="text-brand-700">− {fmtNum(edit.orderDiscount)}</b>}
          <button type="button" className={cn(link, 'text-brand-700')} onClick={() => setOpenDisc(!openDisc)} aria-expanded={openDisc}>
            {openDisc ? 'Hide' : edit.orderDiscount > 0 ? 'Change' : 'Add'}
          </button>
        </div>
        {openDisc && (
          <div className="mb-2 rounded-lg bg-sunken p-3">
            <DiscountBox disc={edit.orderDisc} scope="off the whole order" off={edit.orderDiscount} currency={currency} onChange={edit.setOrderDisc} />
          </div>
        )}
      </div>
      <Delivery edit={edit} currency={currency} />
      {edit.general.length > 0 && (
        <div role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm font-semibold text-red-700">
          {edit.general.map((g) => (
            <p key={g}>{g}</p>
          ))}
        </div>
      )}
    </div>
  );
}
