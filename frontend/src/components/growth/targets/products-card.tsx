'use client';

import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { fullMoney, money } from '@/lib/format-number';
import { monthLabel, planApi, type PlanMonth } from '@/lib/growth-plan';
import { useGrowth } from '@/components/growth/growth-filters';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import { SearchInput } from '@/components/ui/search-input';
import { NumCell, td, th } from './parts';

interface Row { units?: number | null; adBudget?: number | null; sizes?: Record<string, number | null> }

/** Unit targets and ad budgets for the products that matter; everything else is "all other products". */
export function ProductsCard({ m, canEdit, onSaved }: { m: PlanMonth; canEdit: boolean; onSaved: () => void }) {
  const { mode } = useGrowth();
  const toast = useToast();
  const cur = m.currency;
  const f = (v: number | null | undefined) => money(v ?? null, cur, mode);
  const [draft, setDraft] = useState<Record<string, Row>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);

  const added = Object.keys(draft).filter((k) => !m.products.some((p) => p.key === k));
  const patch = (key: string, r: Row) => setDraft((d) => ({ ...d, [key]: { ...d[key], ...r, sizes: { ...d[key]?.sizes, ...r.sizes } } }));
  const dirty = Object.keys(draft).length;

  // Live totals while typing: the same sum the server makes.
  const live = useMemo(() => {
    let sales = 0;
    let budget = 0;
    for (const p of m.products) {
      const d = draft[p.key];
      const units = d?.units === undefined ? p.units : d.units ?? 0;
      sales += p.units > 0 ? (p.salesTarget / p.units) * units : 0;
      budget += (d?.adBudget === undefined ? p.adBudget : d.adBudget) ?? 0;
    }
    const perUnit = (k: string) => {
      const a = m.addable.find((x) => x.key === k);
      const share = m.target && m.targetGross ? m.target / m.targetGross : 1;
      return a && a.units90 > 0 ? (a.gross90 / a.units90) * share : 0;
    };
    for (const k of Object.keys(draft)) {
      if (m.products.some((p) => p.key === k)) continue;
      sales += (draft[k].units ?? 0) * perUnit(k);
      budget += draft[k].adBudget ?? 0;
    }
    return { sales, budget, perUnit };
  }, [draft, m]);

  const save = async () => {
    setSaving(true);
    try {
      await planApi.saveProducts(m.month, Object.entries(draft).map(([key, d]) => {
        const p = m.products.find((x) => x.key === key);
        const sizes = d.sizes && Object.keys(d.sizes).length
          ? (p?.sizes ?? []).map((s) => ({ label: s.label, units: (d.sizes as Record<string, number | null>)[s.label] === undefined ? s.units : (d.sizes as Record<string, number | null>)[s.label] })).filter((s): s is { label: string; units: number } => !!s.units)
          : undefined;
        return { key, units: d.units === undefined ? p?.units ?? null : d.units == null ? null : Math.round(d.units), ...(d.adBudget !== undefined ? { adBudget: d.adBudget } : {}), ...(sizes ? { sizes } : {}) };
      }));
      setDraft({});
      toast.success('Product targets saved');
      onSaved();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save the product targets.');
    } finally {
      setSaving(false);
    }
  };

  const total = m.target;
  const budget = m.needs.adBudget;
  const restSales = total == null ? null : total - live.sales;
  const restBudget = budget == null ? null : budget - live.budget;
  const over = (restSales != null && restSales < -1) || (restBudget != null && restBudget < -1);
  const running = m.state === 'running';
  const list = m.addable.filter((p) => !added.includes(p.key) && p.title.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-ink">Products, {monthLabel(m.month, true)}</h2>
          <p className="text-sm text-muted">Units and ad budget for the products that matter. A bundle counts the products inside it.</p>
        </div>
        {canEdit && <Button size="sm" variant="secondary" onClick={() => setPicking(true)}><Plus size={14} /> Add product</Button>}
      </div>

      {!m.products.length && !added.length ? (
        <p className="py-8 text-center text-sm text-muted">No product targets for this month yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table data-keep-table className="w-full" style={{ minWidth: 940 }}>
            <thead>
              <tr>
                <th className={th}>Product</th>
                <th className={th}>Units</th>
                <th className={th}>Sold</th>
                <th className={th}>Sales</th>
                <th className={th}>Ad budget</th>
                <th className={th}>Ads spent</th>
                <th className={th}>Ads per unit</th>
                <th className={th}>In stock</th>
                {canEdit && <th className={th}><span className="sr-only">Remove</span></th>}
              </tr>
            </thead>
            <tbody>
              {m.products.map((p) => {
                const d = draft[p.key];
                const units = d?.units === undefined ? p.units : d.units;
                const due = p.units * m.shareDone;
                const late = m.state !== 'ahead' && p.soldToYesterday < due * 0.95;
                const toSell = Math.max(0, (units ?? 0) - p.sold);
                const per = p.sold > 0 && p.spend > 0 ? p.spend / p.sold : null;
                const plan = p.adBudget && p.units ? p.adBudget / p.units : null;
                return (
                  <Fragment key={p.key}>
                    <tr className={cn(units == null && 'opacity-50')}>
                      <td className={cn(td, 'max-w-[240px] whitespace-normal max-sm:max-w-[130px]')}>
                        <span className="font-semibold">{p.title}</span>
                        {p.sizes.length > 0 && (
                          <button type="button" aria-expanded={open === p.key} onClick={() => setOpen(open === p.key ? null : p.key)} className="ml-2 inline-flex min-h-[28px] items-center gap-0.5 text-xs font-semibold text-muted hover:text-ink">
                            Sizes <ChevronDown size={12} className={cn('transition-transform', open === p.key && 'rotate-180')} />
                          </button>
                        )}
                      </td>
                      <td className={td}><NumCell id={`u-${p.key}`} label={`Units, ${p.title}`} value={units} disabled={!canEdit} dirty={d?.units !== undefined} onChange={(v) => patch(p.key, { units: v })} /></td>
                      <td className={td}>
                        {m.state === 'ahead' ? '–' : (
                          <span className={cn(late && 'font-bold text-amber-700 dark:text-amber-300')} title={running ? `Should be ${Math.round(due).toLocaleString('en-US')} by now` : undefined}>
                            {p.sold.toLocaleString('en-US')}
                            {running && <span className="block text-xs font-normal text-muted">{Math.round(due).toLocaleString('en-US')} due by now</span>}
                          </span>
                        )}
                      </td>
                      <td className={td} title={`${fullMoney(p.avgPrice, cur)} a unit`}>{f(p.units > 0 ? (p.salesTarget / p.units) * (units ?? 0) : 0)}</td>
                      <td className={td}><NumCell id={`b-${p.key}`} label={`Ad budget, ${p.title}`} value={d?.adBudget === undefined ? p.adBudget : d.adBudget} disabled={!canEdit} dirty={d?.adBudget !== undefined} onChange={(v) => patch(p.key, { adBudget: v })} /></td>
                      <td className={td} title={fullMoney(p.spend, cur)}>{m.state === 'ahead' ? '–' : f(p.spend)}</td>
                      <td className={cn(td, per != null && plan != null && per > plan * 1.15 && 'font-bold text-red-600 dark:text-red-400')} title={plan != null ? `Plan ${fullMoney(plan, cur)}` : undefined}>
                        {per != null ? f(per) : plan != null ? <span className="text-muted">{f(plan)} planned</span> : '–'}
                      </td>
                      <td className={td}>
                        {p.stock == null ? <span className="text-muted">Not counted</span> : p.stock.toLocaleString('en-US')}
                        {p.stock != null && m.state !== 'done' && p.stock < toSell && <span className="block text-xs font-bold text-red-600 dark:text-red-400">{(toSell - p.stock).toLocaleString('en-US')} short</span>}
                      </td>
                      {canEdit && (
                        <td className={td}>
                          <button type="button" aria-label={`${units == null ? 'Keep' : 'Remove'} ${p.title}`} onClick={() => patch(p.key, { units: units == null ? p.units : null })} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink">
                            {units == null ? <Plus size={15} /> : <X size={15} />}
                          </button>
                        </td>
                      )}
                    </tr>
                    {open === p.key && p.sizes.map((s) => (
                      <tr key={s.label} className="bg-sunken/40">
                        <td className={cn(td, 'pl-6 text-muted')}>{s.label}</td>
                        <td className={td}><NumCell id={`s-${p.key}-${s.label}`} label={`Units, ${p.title}, ${s.label}`} value={d?.sizes?.[s.label] === undefined ? s.units : d.sizes[s.label]} disabled={!canEdit} dirty={d?.sizes?.[s.label] !== undefined} onChange={(v) => patch(p.key, { sizes: { [s.label]: v } })} /></td>
                        <td className={td}>{m.state === 'ahead' ? '–' : s.sold.toLocaleString('en-US')}</td>
                        <td className={td} colSpan={canEdit ? 6 : 5} />
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
              {added.map((k) => {
                const a = m.addable.find((x) => x.key === k);
                return (
                  <tr key={k}>
                    <td className={cn(td, 'max-w-[240px] whitespace-normal font-semibold max-sm:max-w-[130px]')}>{a?.title ?? 'Product'}<span className="block text-xs font-normal text-muted">{a?.units90.toLocaleString('en-US')} sold in 90 days</span></td>
                    <td className={td}><NumCell id={`u-${k}`} label={`Units, ${a?.title}`} value={draft[k].units ?? null} dirty onChange={(v) => patch(k, { units: v })} /></td>
                    <td className={td}>–</td>
                    <td className={td}>{f((draft[k].units ?? 0) * live.perUnit(k))}</td>
                    <td className={td}><NumCell id={`b-${k}`} label={`Ad budget, ${a?.title}`} value={draft[k].adBudget ?? null} dirty onChange={(v) => patch(k, { adBudget: v })} /></td>
                    <td className={td}>–</td>
                    <td className={td}>{draft[k].units && draft[k].adBudget ? f((draft[k].adBudget as number) / (draft[k].units as number)) : '–'}</td>
                    <td className={td}>–</td>
                    <td className={td}>
                      <button type="button" aria-label={`Remove ${a?.title}`} onClick={() => setDraft((d) => { const n = { ...d }; delete n[k]; return n; })} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"><X size={15} /></button>
                    </td>
                  </tr>
                );
              })}
              <tr>
                <td className={cn(td, 'text-muted')}>All other products</td>
                <td className={td} /><td className={td} />
                <td className={td}>{restSales == null ? '–' : f(Math.max(0, restSales))}</td>
                <td className={td}>{restBudget == null ? '–' : f(Math.max(0, restBudget))}</td>
                <td className={td}>{m.state === 'ahead' ? '–' : f(m.others.spend)}</td>
                <td className={td} colSpan={canEdit ? 3 : 2} />
              </tr>
              <tr className="font-bold">
                <td className={td}>Target</td><td className={td} /><td className={td} />
                <td className={td}>{f(total)}</td><td className={td}>{f(budget)}</td>
                <td className={td}>{m.state === 'ahead' ? '–' : f(m.ads.total)}</td>
                <td className={td} colSpan={canEdit ? 3 : 2} />
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {over && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">The products add up to more than the {restSales != null && restSales < -1 ? 'sales target' : 'ad budget'}, by {f(-(restSales != null && restSales < -1 ? restSales : (restBudget as number)))}.</p>}
      <p className="mt-2 text-xs text-muted">Sales = units × the product’s average price over 90 days. Ad budgets here are a plan: they don’t change any ad. {m.ads.unlinked > 0 && m.state !== 'ahead' && <>{f(m.ads.unlinked)} went to ads that sell an unknown product, see below.</>}</p>

      {dirty > 0 && (
        <div className="animate-rise sticky bottom-3 z-20 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ink px-4 py-3 text-surface shadow-lg">
          <span className="text-sm font-semibold">{dirty} {dirty === 1 ? 'product' : 'products'} changed, not saved yet</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => setDraft({})} className="min-h-[36px] rounded-lg px-3 text-sm font-semibold opacity-80 hover:opacity-100">Discard</button>
            <Button size="sm" loading={saving} onClick={() => void save()}>Save products</Button>
          </span>
        </div>
      )}

      <Modal open={picking} onClose={() => setPicking(false)} title="Add a product" footer={<Button onClick={() => setPicking(false)}>Done</Button>}>
        <SearchInput value={q} onChange={setQ} placeholder="Search products" autoFocus />
        <ul className="mt-3 divide-y divide-line">
          {list.map((p) => (
            <li key={p.key}>
              <button type="button" onClick={() => patch(p.key, { units: null })} className="flex min-h-[48px] w-full items-center justify-between gap-3 py-2 text-left hover:bg-sunken">
                <span className="text-sm font-semibold text-ink">{p.title}</span>
                <span className="shrink-0 text-xs text-muted">{p.units90.toLocaleString('en-US')} sold in 90 days</span>
              </button>
            </li>
          ))}
          {!list.length && <li className="py-6 text-center text-sm text-muted">{q ? 'No product matches.' : 'Every product that sold in the last 90 days is in the list.'}</li>}
        </ul>
      </Modal>
    </Card>
  );
}
