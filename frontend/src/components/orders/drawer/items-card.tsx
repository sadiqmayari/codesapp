'use client';

import { useState } from 'react';
import { Package } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Section, type MoneyFmt } from './shared';

export interface DrawerItem {
  title: string;
  quantity: number;
  variantTitle: string | null;
  unitPrice: number | null;
  originalUnitPrice?: number | null;
  lineDiscount?: number | null;
  lineTotal: number | null;
  image: string | null;
}

/**
 * Order money lines that always reconcile:
 * Items before discount (gross) − discounts = items after discount
 * + shipping + tax = order total; − received − refunded → COD to collect.
 */
export interface OrderMoney {
  itemsGross: number | null;
  discountTotal: number;
  discounts: Array<{ label: string; detail: string | null; amount: number | null }>;
  itemsAfter: number | null;
  shipping: number | null;
  tax: number | null;
  received: number;
  refunded: number;
  /** cancelled / returned orders are not counted in net sales */
  state: 'kept' | 'cancelled' | 'returned';
}

/** Advance (partial payment) kept by CodesApp + the inline Record/Edit control. */
export interface AdvanceInfo {
  amount: number | null;
  /** true = only CodesApp has it (Shopify plan can't record part-payments). */
  codesAppOnly: boolean;
  /** Set when the advance can be recorded/changed (unbooked, active order). */
  onSave?: (amount: number | null) => Promise<void>;
}

export function ItemsCard({
  items,
  money,
  m,
  total,
  outstanding,
  paid,
  advance,
}: {
  items: DrawerItem[];
  money: MoneyFmt;
  m: OrderMoney;
  total: number | null;
  outstanding: number;
  paid: boolean;
  advance?: AdvanceInfo;
}) {
  const hasAdvance = (advance?.amount ?? 0) > 0;
  const units = items.reduce((n, it) => n + (it.quantity ?? 0), 0);
  return (
    <Section
      title="Items"
      icon={<Package size={13} />}
      right={<span className="text-muted">{units} {units === 1 ? 'item' : 'items'}</span>}
    >
      <div className="divide-y divide-line">
        {items.map((it, i) => {
          const struck =
            it.originalUnitPrice != null &&
            it.unitPrice != null &&
            it.originalUnitPrice - it.unitPrice > 0.009;
          return (
            <div key={i} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              {it.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={it.image} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
              ) : (
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sunken text-muted">
                  <Package size={16} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold leading-snug text-ink min-w-0 break-words [word-break:break-word]">
                  {it.title}
                  <span className="ml-1.5 rounded-md bg-sunken px-1.5 py-px text-xs font-extrabold text-muted">
                    ×{it.quantity}
                  </span>
                </p>
                {it.variantTitle && <p className="text-xs text-muted">{it.variantTitle}</p>}
              </div>
              <div className="shrink-0 text-right text-[12.5px] tabular-nums">
                {struck && (
                  <div className="text-muted line-through">
                    {money((it.originalUnitPrice ?? 0) * (it.quantity ?? 0))}
                  </div>
                )}
                <div className="font-bold text-ink">{money(it.lineTotal ?? it.unitPrice)}</div>
                {it.lineDiscount != null && it.lineDiscount > 0.009 && !struck && (
                  <div className="text-xs text-brand-700">− {money(it.lineDiscount)}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 space-y-1 border-t border-line pt-3 text-[13px] tabular-nums">
        {m.itemsGross != null && (
          <Row label="Items before discount" value={money(m.itemsGross)} hint="gross" />
        )}
        {m.discountTotal > 0.009 &&
          (m.discounts.length > 1 ? (
            <>
              {m.discounts.map((d, i) => (
                <Row
                  key={i}
                  label={`Discount · ${d.label}${d.detail ? ` (${d.detail})` : ''}`}
                  value={d.amount != null ? `− ${money(d.amount)}` : ''}
                  className="text-brand-700"
                />
              ))}
              <Row label="Total discounts" value={`− ${money(m.discountTotal)}`} className="text-brand-700" />
            </>
          ) : (
            <Row
              label={
                m.discounts[0]
                  ? `Discount · ${m.discounts[0].label}${m.discounts[0].detail ? ` (${m.discounts[0].detail})` : ''}`
                  : 'Discount'
              }
              value={`− ${money(m.discountTotal)}`}
              className="text-brand-700"
            />
          ))}
        {m.itemsAfter != null && (m.discountTotal > 0.009 || m.itemsGross == null) && (
          <Row label="Items after discount" value={money(m.itemsAfter)} strong />
        )}
        {m.shipping != null && <Row label="Shipping" value={m.shipping > 0.009 ? `+ ${money(m.shipping)}` : 'Free'} />}
        {m.tax != null && m.tax > 0.009 && <Row label="Tax" value={`+ ${money(m.tax)}`} />}
        <div className="!mt-2 border-t border-line pt-2">
          <Row label="Order total" value={money(total)} strong />
        </div>
        {m.received > 0.009 && outstanding > 0.009 && (
          <Row
            label="Advance received"
            value={`− ${money(m.received)}`}
            hint={hasAdvance && advance?.codesAppOnly ? 'saved in CodesApp' : undefined}
            className={hasAdvance ? 'text-violet-700 dark:text-violet-300' : undefined}
          />
        )}
        {m.refunded > 0.009 && <Row label="Refunded" value={money(m.refunded)} />}
        {outstanding > 0 ? (
          <Row
            label="COD to collect"
            value={money(outstanding)}
            className="mt-1 rounded-lg bg-amber-50 px-2 py-1.5 font-extrabold text-amber-800"
          />
        ) : (
          <Row
            label="Balance"
            value={paid ? 'Paid' : 'Nothing to collect'}
            className="text-brand-700"
          />
        )}
        {advance?.onSave && (outstanding > 0.009 || hasAdvance) && (
          <AdvanceEditor
            current={advance.amount}
            total={total}
            money={money}
            onSave={advance.onSave}
          />
        )}
        {m.state !== 'kept' && m.itemsAfter != null && (
          <p className="pt-1 text-xs font-semibold text-red-600 dark:text-red-400">
            {m.state === 'returned' ? 'Returned' : 'Cancelled'} · {money(m.itemsAfter)} not counted in net sales.
          </p>
        )}
      </div>
    </Section>
  );
}

/**
 * Record / change / clear the advance before the order is booked. CodesApp
 * keeps it (Shopify records part-payments only on Plus); the courier is then
 * booked for total - advance.
 */
function AdvanceEditor({
  current,
  total,
  money,
  onSave,
}: {
  current: number | null;
  total: number | null;
  money: MoneyFmt;
  onSave: (amount: number | null) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState(current ? String(current) : '');
  const [busy, setBusy] = useState(false);
  const n = Number(val);
  const valid = val.trim() === '' || (Number.isFinite(n) && n >= 0 && (total == null || n < total));
  const save = async (amount: number | null) => {
    setBusy(true);
    try {
      await onSave(amount);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };
  if (!open)
    return (
      <button
        type="button"
        onClick={() => {
          setVal(current ? String(current) : '');
          setOpen(true);
        }}
        className="!mt-2 text-xs font-bold text-violet-700 hover:underline dark:text-violet-300"
      >
        {current ? 'Edit advance' : 'Customer paid part? Record advance'}
      </button>
    );
  return (
    <div className="!mt-2 rounded-lg border border-violet-200 bg-violet-50 p-2.5 dark:border-violet-900 dark:bg-violet-950/40">
      <label htmlFor="advance-amount" className="block text-xs font-semibold text-violet-800 dark:text-violet-200">
        Advance received
      </label>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <input
          id="advance-amount"
          type="number"
          inputMode="decimal"
          min={0}
          value={val}
          onChange={(e) => setVal(e.target.value)}
          placeholder="e.g. 2000"
          className="w-32 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm text-ink"
        />
        <button
          type="button"
          disabled={busy || !valid}
          onClick={() => save(val.trim() === '' || n === 0 ? null : n)}
          className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
        {current ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => save(null)}
            className="text-xs font-semibold text-muted hover:text-ink"
          >
            Remove
          </button>
        ) : null}
        <button type="button" onClick={() => setOpen(false)} className="text-xs text-muted hover:text-ink">
          Cancel
        </button>
      </div>
      <p className="mt-1 text-xs text-violet-800/80 dark:text-violet-200/80">
        {valid && n > 0 && total != null
          ? `Courier will collect ${money(Math.max(0, total - n))}.`
          : valid
            ? 'Leave empty to remove the advance.'
            : `Must be less than the order total (${money(total)}). If they paid everything, use Mark as paid.`}
      </p>
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  className,
  hint,
}: {
  label: string;
  value: string;
  strong?: boolean;
  className?: string;
  hint?: string;
}) {
  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      <span className={cn(!className && 'text-muted', strong && 'font-bold text-ink')}>
        {label}
        {hint && <span className="ml-1 text-xs font-normal text-muted">({hint})</span>}
      </span>
      <span data-nko="val" data-strong={strong ? '' : undefined} className={cn('font-semibold', !className && 'text-ink', strong && 'text-[15px] font-extrabold')}>
        {value}
      </span>
    </div>
  );
}
