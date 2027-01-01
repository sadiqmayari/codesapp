'use client';

import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { planApi, type PlanBrandSetup } from '@/lib/growth-plan';
import { calendarApi, TYPE_DOT, TYPE_LABEL, type CampaignType, type EventInput, type PlanEvent } from '@/lib/marketing-calendar';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { SideSheet } from '@/components/ui/side-sheet';
import { SearchInput } from '@/components/ui/search-input';
import { NumCell } from '@/components/growth/targets/parts';

const inp = 'mt-1 block w-full rounded-lg border border-line bg-surface px-3 text-base text-ink outline-none focus:border-brand-500';
const lbl = 'block text-sm font-semibold text-muted';

/** Add or change a campaign. */
export function EventForm({ value, brands, month, onClose, onSaved }: { value: PlanEvent | 'new' | null; brands: Array<{ id: number; name: string }>; month: string; onClose: () => void; onSaved: (e: PlanEvent) => void }) {
  const toast = useToast();
  const [f, setF] = useState<EventInput>({});
  const [products, setProducts] = useState<PlanBrandSetup['products']>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!value) return;
    setQ('');
    setF(value === 'new' ? { title: '', type: 'campaign', brandId: 0, from: `${month}-01`, to: `${month}-07`, datesOpen: false, quiet: false, offer: '', brief: '', uplift: null, productKeys: [] } : { ...value });
    planApi.brands().then((r) => setProducts(r.products)).catch(() => setProducts([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const set = <K extends keyof EventInput>(k: K, v: EventInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const keys = useMemo(() => f.productKeys ?? [], [f.productKeys]);
  const found = useMemo(() => (q.trim() ? products.filter((p) => !keys.includes(p.key) && p.title.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : []), [q, products, keys]);
  const save = async () => {
    if (!f.title?.trim()) return toast.error('Give the campaign a name.');
    setBusy(true);
    try {
      const { title, type, brandId, from, to, datesOpen, quiet, offer, brief, uplift, productKeys } = f;
      const body: EventInput = { title, type, brandId, from, to: to && from && to < from ? from : to, datesOpen, quiet, offer, brief, uplift, productKeys };
      const e = value === 'new' ? await calendarApi.create(body) : await calendarApi.update((value as PlanEvent).id, body);
      toast.success('Campaign saved');
      onSaved(e);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save the campaign.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <SideSheet open={!!value} onClose={onClose} title={value === 'new' ? 'Add campaign' : 'Change campaign'} footer={<div className="flex justify-end"><Button loading={busy} onClick={() => void save()}>Save campaign</Button></div>}>
      <div className="space-y-5">
        <label className={lbl}>Name<input value={f.title ?? ''} maxLength={160} onChange={(e) => set('title', e.target.value)} className={cn(inp, 'h-11')} /></label>
        <div>
          <span className={lbl}>Type</span>
          <div role="group" aria-label="Type" className="mt-1 flex flex-wrap gap-2">
            {(Object.keys(TYPE_LABEL) as CampaignType[]).map((t) => (
              <button key={t} type="button" aria-pressed={f.type === t} onClick={() => set('type', t)} className={cn('inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3 text-sm font-semibold text-ink', f.type === t ? 'border-ink' : 'border-line')}><i className={cn('h-3 w-3 rounded-sm', TYPE_DOT[t])} />{TYPE_LABEL[t]}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className={lbl}>First day<input type="date" value={f.from ?? ''} onChange={(e) => e.target.value && set('from', e.target.value)} className={cn(inp, 'h-11')} /></label>
          <label className={lbl}>Last day<input type="date" value={f.to ?? ''} min={f.from} onChange={(e) => e.target.value && set('to', e.target.value)} className={cn(inp, 'h-11')} /></label>
        </div>
        <label className="flex min-h-[40px] items-center gap-3 text-sm text-ink"><input type="checkbox" checked={!!f.datesOpen} onChange={(e) => set('datesOpen', e.target.checked)} className="h-5 w-5 accent-brand-600" />The exact days are not fixed yet</label>
        {brands.length > 1 && <label className={lbl}>Brand<select value={f.brandId ?? 0} onChange={(e) => set('brandId', Number(e.target.value))} className={cn(inp, 'h-11')}><option value={0}>All brands</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
        <label className={lbl}>Offer<input value={f.offer ?? ''} maxLength={255} onChange={(e) => set('offer', e.target.value)} placeholder="One day, 23% off" className={cn(inp, 'h-11')} /></label>
        <label className={lbl}>Brief<textarea rows={4} value={f.brief ?? ''} maxLength={10000} onChange={(e) => set('brief', e.target.value)} className={cn(inp, 'py-2')} /></label>
        <div>
          <span className={lbl}>Products</span>
          <ul className="mt-1 flex flex-wrap gap-2">
            {keys.map((k) => <li key={k} className="inline-flex items-center gap-1 rounded-full bg-sunken py-1 pl-3 pr-1 text-sm text-ink">{products.find((p) => p.key === k)?.title ?? 'Product'}<button type="button" aria-label="Remove product" onClick={() => set('productKeys', keys.filter((x) => x !== k))} className="grid h-7 w-7 place-items-center rounded-full hover:bg-line"><X size={13} /></button></li>)}
          </ul>
          <SearchInput value={q} onChange={setQ} placeholder="Add a product" className="mt-2" />
          {found.length > 0 && <ul className="mt-1 divide-y divide-line rounded-lg border border-line">{found.map((p) => <li key={p.key}><button type="button" onClick={() => { set('productKeys', [...keys, p.key]); setQ(''); }} className="min-h-[44px] w-full px-3 text-left text-sm text-ink hover:bg-sunken">{p.title}</button></li>)}</ul>}
          <p className="mt-1 text-xs text-muted">With products chosen, stock is checked and the result counts only them. Empty = everything.</p>
        </div>
        <div>
          <span className={lbl}>Extra sales you expect on these days</span>
          <div className="mt-1 w-36"><NumCell id="uplift" label="Extra sales in percent" suffix="%" value={f.uplift == null ? null : Math.round(f.uplift * 100)} onChange={(v) => set('uplift', v == null ? null : Math.min(2000, v) / 100)} /></div>
          <p className="mt-1 text-xs text-muted">Against a normal day. The daily pace of the month gives these days a bigger share. Empty = like any other day.</p>
        </div>
        <label className="flex min-h-[40px] items-center gap-3 text-sm text-ink"><input type="checkbox" checked={!!f.quiet} onChange={(e) => set('quiet', e.target.checked)} className="h-5 w-5 accent-brand-600" />Quiet days: no sale posts</label>
      </div>
    </SideSheet>
  );
}
