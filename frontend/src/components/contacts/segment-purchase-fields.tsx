'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import type { SegmentFilter } from '@/lib/crm-types';
import type { ProductOption } from '@/lib/segments';

const inputCls =
  'w-full h-9 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink focus:border-brand-500 focus:outline-none';

function NumField({
  id,
  label,
  value,
  onChange,
  placeholder,
  suffix,
}: {
  id: string;
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  placeholder?: string;
  suffix?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-ink mb-1">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <input
          id={id}
          type="number"
          min={0}
          inputMode="numeric"
          value={value ?? ''}
          placeholder={placeholder ?? 'Any'}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)))}
          className={inputCls}
        />
        {suffix && <span className="text-xs text-muted shrink-0">{suffix}</span>}
      </div>
    </div>
  );
}

/** Product search + chips. Keys = `customer_products.product_key`. */
function ProductPicker({
  id,
  label,
  value,
  onChange,
  titles,
  onTitle,
}: {
  id: string;
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  titles: Record<string, string>;
  onTitle: (key: string, title: string) => void;
}) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<ProductOption[]>([]);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    if (!open) return;
    const my = ++seq.current;
    const t = setTimeout(() => {
      apiFetch<ProductOption[]>(`/contacts/segments/products${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)
        .then((r) => {
          if (my === seq.current) setHits(r);
        })
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(t);
  }, [q, open]);

  const name = (k: string) => titles[k] ?? (k.startsWith('t:') ? k.slice(2) : 'Product');

  return (
    <div className="relative">
      <label htmlFor={id} className="block text-xs font-semibold text-ink mb-1">
        {label}
      </label>
      {value.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1.5">
          {value.map((k) => (
            <span key={k} className="inline-flex items-center gap-1 rounded-full border border-line bg-sunken px-2 py-0.5 text-xs text-ink">
              {name(k)}
              <button
                type="button"
                aria-label={`Remove ${name(k)}`}
                onClick={() => onChange(value.filter((x) => x !== k))}
                className="rounded-full p-0.5 text-muted hover:text-red-600"
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        id={id}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Search products customers bought…"
        className={inputCls}
      />
      {open && hits.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-line bg-surface shadow-lg origin-top animate-pop-in">
          {hits
            .filter((h) => !value.includes(h.key))
            .map((h) => (
              <li key={h.key}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onTitle(h.key, h.title);
                    onChange([...value, h.key].slice(0, 20));
                    setQ('');
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-sunken"
                >
                  <span className="truncate text-ink">{h.title}</span>
                  <span className="shrink-0 text-xs text-muted">{h.buyers.toLocaleString()} buyers</span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Segment editor — the "what they bought" half (orders, money, timing,
 * returns, products, categories). Mirrors backend `purchaseConds`.
 */
export function SegmentPurchaseFields({
  f,
  set,
}: {
  f: SegmentFilter;
  set: (patch: Partial<SegmentFilter>) => void;
}) {
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [cats, setCats] = useState<Array<{ category: string; buyers: number }>>([]);

  useEffect(() => {
    apiFetch<ProductOption[]>('/contacts/segments/products')
      .then((r) => setTitles((cur) => ({ ...Object.fromEntries(r.map((p) => [p.key, p.title])), ...cur })))
      .catch(() => undefined);
    apiFetch<Array<{ category: string; buyers: number }>>('/contacts/segments/categories')
      .then(setCats)
      .catch(() => setCats([]));
  }, []);
  const onTitle = (k: string, t: string) => setTitles((cur) => ({ ...cur, [k]: t }));
  const tri = (v: boolean | undefined) => (v === true ? 'yes' : v === false ? 'no' : '');
  const fromTri = (v: string) => (v === 'yes' ? true : v === 'no' ? false : undefined);

  return (
    <div className="space-y-4">
      <fieldset className="space-y-3 rounded-xl border border-line p-3">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">Orders</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumField id="seg-omin" label="Orders kept, at least" value={f.ordersMin} onChange={(v) => set({ ordersMin: v })} />
          <NumField id="seg-omax" label="Orders kept, at most" value={f.ordersMax} onChange={(v) => set({ ordersMax: v })} />
          <NumField id="seg-lmin" label="Net spent, at least" value={f.ltvMin} onChange={(v) => set({ ltvMin: v })} />
          <NumField id="seg-lmax" label="Net spent, at most" value={f.ltvMax} onChange={(v) => set({ ltvMax: v })} />
          <NumField id="seg-lw" label="Ordered in the last" value={f.lastOrderWithinDays} onChange={(v) => set({ lastOrderWithinDays: v })} suffix="days" />
          <NumField id="seg-nf" label="No order for" value={f.noOrderForDays} onChange={(v) => set({ noOrderForDays: v })} suffix="days" />
          <NumField id="seg-fw" label="First order in the last" value={f.firstOrderWithinDays} onChange={(v) => set({ firstOrderWithinDays: v })} suffix="days" />
          <NumField id="seg-rmin" label="Returned parcels, at least" value={f.returnedMin} onChange={(v) => set({ returnedMin: v })} />
          <NumField id="seg-rr" label="Return rate, at least" value={f.returnRateMin} onChange={(v) => set({ returnRateMin: v })} suffix="%" />
          <div>
            <label htmlFor="seg-ad" className="block text-xs font-semibold text-ink mb-1">
              Came from a WhatsApp ad
            </label>
            <select id="seg-ad" value={tri(f.fromAd)} onChange={(e) => set({ fromAd: fromTri(e.target.value) })} className={inputCls}>
              <option value="">Any</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>
          <NumField id="seg-mw" label="Messaged in the last" value={f.messagedWithinDays} onChange={(v) => set({ messagedWithinDays: v })} suffix="days" />
          <NumField id="seg-nm" label="No message for" value={f.noMessageForDays} onChange={(v) => set({ noMessageForDays: v })} suffix="days" />
        </div>
        <p className="text-xs text-muted">Net spent = after discount, without cancelled or returned orders.</p>
      </fieldset>

      <fieldset className="space-y-3 rounded-xl border border-line p-3">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">Products</legend>
        <ProductPicker
          id="seg-bought"
          label="Bought"
          value={f.boughtProducts ?? []}
          onChange={(v) => set({ boughtProducts: v })}
          titles={titles}
          onTitle={onTitle}
        />
        {(f.boughtProducts?.length ?? 0) > 1 && (
          <div className="inline-flex rounded-lg border border-line overflow-hidden text-xs" role="group" aria-label="Product match">
            {(['any', 'all'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={(f.productMode ?? 'any') === m}
                onClick={() => set({ productMode: m })}
                className={`px-2.5 py-1 font-semibold ${(f.productMode ?? 'any') === m ? 'bg-ink text-surface' : 'text-muted hover:bg-sunken'}`}
              >
                {m === 'any' ? 'Any of these' : 'All of these'}
              </button>
            ))}
          </div>
        )}
        <ProductPicker
          id="seg-notbought"
          label="Never bought"
          value={f.notBoughtProducts ?? []}
          onChange={(v) => set({ notBoughtProducts: v })}
          titles={titles}
          onTitle={onTitle}
        />
        {cats.length > 0 && (
          <div>
            <span className="block text-xs font-semibold text-ink mb-1">Bought from category</span>
            <div className="flex flex-wrap gap-1.5">
              {cats.map((c) => {
                const on = (f.boughtCategories ?? []).includes(c.category);
                return (
                  <button
                    key={c.category}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      set({
                        boughtCategories: on
                          ? (f.boughtCategories ?? []).filter((x) => x !== c.category)
                          : [...(f.boughtCategories ?? []), c.category],
                      })
                    }
                    className={`rounded-full border px-2.5 py-0.5 text-xs ${on ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line text-ink hover:bg-sunken'}`}
                  >
                    {c.category}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <NumField id="seg-bw" label="Bought in the last" value={f.boughtWithinDays} onChange={(v) => set({ boughtWithinDays: v })} suffix="days" />
          <NumField id="seg-pom" label="In at least N orders" value={f.productOrdersMin} onChange={(v) => set({ productOrdersMin: v })} />
          <NumField id="seg-cu" label="Category items, at least" value={f.categoryUnitsMin} onChange={(v) => set({ categoryUnitsMin: v })} />
        </div>
      </fieldset>
    </div>
  );
}

/** Plain-words summary of the purchase half of a filter. */
export function purchaseSummary(f: SegmentFilter): string[] {
  const p: string[] = [];
  if (f.ordersMin != null && f.ordersMax != null && f.ordersMin === f.ordersMax) p.push(`${f.ordersMin} orders`);
  else {
    if (f.ordersMin != null) p.push(`${f.ordersMin}+ orders`);
    if (f.ordersMax != null) p.push(`≤ ${f.ordersMax} orders`);
  }
  if (f.hasOrders === true) p.push('has ordered');
  if (f.hasOrders === false) p.push('never ordered');
  if (f.ltvMin != null) p.push(`spent ≥ ${f.ltvMin.toLocaleString()}`);
  if (f.ltvMax != null) p.push(`spent ≤ ${f.ltvMax.toLocaleString()}`);
  if (f.lastOrderWithinDays) p.push(`ordered in ${f.lastOrderWithinDays}d`);
  if (f.noOrderForDays) p.push(`no order ${f.noOrderForDays}d`);
  if (f.firstOrderWithinDays) p.push(`first order in ${f.firstOrderWithinDays}d`);
  if (f.returnedMin) p.push(`${f.returnedMin}+ returns`);
  if (f.returnRateMin) p.push(`return rate ≥ ${f.returnRateMin}%`);
  if (f.fromAd === true) p.push('from ad');
  if (f.messagedWithinDays) p.push(`messaged in ${f.messagedWithinDays}d`);
  if (f.noMessageForDays) p.push(`quiet ${f.noMessageForDays}d`);
  if (f.boughtProducts?.length) p.push(`bought ${f.boughtProducts.length} product${f.boughtProducts.length > 1 ? 's' : ''}`);
  if (f.notBoughtProducts?.length) p.push(`not bought ${f.notBoughtProducts.length}`);
  if (f.boughtCategories?.length) p.push(`category: ${f.boughtCategories.join(', ')}`);
  return p;
}
