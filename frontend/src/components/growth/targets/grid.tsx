'use client';

import { useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { fullMoney, money } from '@/lib/format-number';
import { cn } from '@/lib/utils';
import { BASIS_LABEL, monthLabel, planApi, type Basis, type PlanHistory, type PlanTarget, type PlanYear, type TargetEdit } from '@/lib/growth-plan';
import { useGrowth } from '@/components/growth/growth-filters';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog, Modal } from '@/components/ui/modal';
import { NumCell, Seg, td, th } from './parts';

type Draft = Record<string, TargetEdit>;
const keyOf = (brandId: number, month: string) => `${brandId}|${month}`;

/** Twelve months of targets. Edits collect until Save, so a whole year goes in as one change. */
export function TargetGrid({ data, history, brandId, canEdit, month, onMonth, onSaved }: {
  data: PlanYear; history: PlanHistory | null; brandId: number | null; canEdit: boolean; month: string; onMonth: (m: string) => void; onSaved: () => void;
}) {
  const { mode } = useGrowth();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);
  const [ask, setAsk] = useState(false);
  const [rateFor, setRateFor] = useState('');
  const [needRate, setNeedRate] = useState(false);
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => `${data.year}-${String(i + 1).padStart(2, '0')}`), [data.year]);
  const cur = data.currency;
  const brands = brandId ? data.brands.filter((b) => b.id === brandId) : data.brands;
  const one = brands.length === 1 ? brands[0] : null;

  const saved = useMemo(() => new Map(data.targets.map((t) => [keyOf(t.brandId, t.month), t])), [data.targets]);
  /** The basis a brand is typed in: what it was last typed in, gross for a fresh start. */
  const basisOf = (id: number): Basis => Object.values(draft).find((d) => d.brandId === id && d.basis)?.basis ?? data.targets.find((t) => t.brandId === id && t.amount != null)?.basis ?? 'gross';
  const at = (id: number, m: string): Pick<PlanTarget, 'amount' | 'adRatio' | 'reach' | 'content' | 'keepRate'> & { basis: Basis } => {
    const s = saved.get(keyOf(id, m));
    const base = { amount: s?.amount ?? null, adRatio: s?.adRatio ?? null, reach: s?.reach ?? null, content: s?.content ?? null, keepRate: s?.keepRate ?? null, basis: s?.amount != null ? s.basis : basisOf(id) };
    return { ...base, ...draft[keyOf(id, m)] } as typeof base;
  };
  const rate = (id: number, m: string) => (draft[keyOf(id, m)]?.amount === undefined && !draft[keyOf(id, m)]?.basis ? at(id, m).keepRate : null) ?? data.keepRates[id] ?? null;
  const inFigure = (id: number, m: string, want: Basis) => {
    const t = at(id, m);
    if (t.amount == null) return null;
    if (t.basis === want) return t.amount;
    const r = rate(id, m);
    return r ? (want === 'net' ? t.amount * r : t.amount / r) : null;
  };

  const edit = (list: TargetEdit[]) =>
    setDraft((d) => {
      const next = { ...d };
      for (const e of list) {
        const k = keyOf(e.brandId, e.month);
        next[k] = { ...next[k], ...e };
        // A target typed for the first time carries the figure shown above the table.
        if (e.amount != null && !next[k].basis) next[k].basis = at(e.brandId, e.month).basis;
      }
      return next;
    });
  const dirty = Object.keys(draft).length;

  const save = async (replace = false, keepRate?: number) => {
    setSaving(true);
    try {
      await planApi.saveTargets(Object.values(draft).map((d) => (keepRate && d.amount ? { ...d, keepRate } : d)), replace);
      setDraft({});
      setAsk(false);
      setNeedRate(false);
      toast.success('Targets saved');
      onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setAsk(true);
      else if (e instanceof ApiError && e.status === 400 && /share of gross/.test(e.userMessage)) setNeedRate(true);
      else toast.error(e instanceof ApiError ? e.userMessage : 'Could not save the targets.');
    } finally {
      setSaving(false);
    }
  };

  const changeBasis = (b: Basis) => {
    if (!one) return;
    const typed = months.filter((m) => at(one.id, m).amount != null);
    if (typed.length) edit(typed.map((m) => ({ brandId: one.id, month: m, basis: b })));
    else setDraft((d) => ({ ...d, [keyOf(one.id, month)]: { ...d[keyOf(one.id, month)], brandId: one.id, month, basis: b } }));
  };
  const copyJan = (fields: Array<'amount' | 'adRatio' | 'content' | 'reach'>) => {
    if (!one) return;
    const first = at(one.id, months[0]);
    edit(months.slice(1).map((m) => ({ brandId: one.id, month: m, ...Object.fromEntries(fields.map((f) => [f, first[f]])) })));
  };
  const [grow, setGrow] = useState<number | null>(20);
  const raise = (f: 'amount' | 'reach') => {
    if (!one || !grow) return;
    let v = at(one.id, months[0])[f];
    if (!v) return toast.error(`Type January's ${f === 'reach' ? 'reach' : 'sales target'} first.`);
    edit(months.slice(1).map((m) => {
      v = Math.round((v as number) * (1 + grow / 100));
      return { brandId: one.id, month: m, [f]: v };
    }));
  };

  const actual = (id: number, m: string, b: Basis) => history?.rows.find((r) => r.brandId === id && r.month === m)?.[b] ?? null;
  const lastYear = (m: string) => `${data.year - 1}-${m.slice(5)}`;
  const thisMonth = data.today.slice(0, 7);
  const totalNet = (m: string) => {
    const v = data.brands.map((b) => inFigure(b.id, m, 'net'));
    return v.every((x) => x != null) ? v.reduce((a, x) => (a as number) + (x as number), 0) : null;
  };
  const replaced = data.totals.filter((t) => !t.fromPlan && Object.values(draft).some((d) => d.month === t.month));

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-ink">{one ? `${one.name}, ${data.year}` : `All brands, ${data.year}`}</h2>
          <p className="text-sm text-muted">
            {one ? 'Type a target for each month. 40.5m works too.' : 'Sales target per brand. Pick a brand above for ad budget, reach and content.'}
          </p>
        </div>
        {one && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-ink">Sales targets are</span>
            <Seg<Basis> label="Sales targets are" value={basisOf(one.id)} options={[['gross', 'Gross'], ['net', 'Net']]} onChange={changeBasis} disabled={!canEdit} />
          </div>
        )}
      </div>

      {one && canEdit && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="inline-flex items-center gap-1.5 font-semibold text-muted">Raise by <span className="w-20"><NumCell id="grow" label="Percent a month" value={grow} onChange={setGrow} suffix="%" narrow /></span> a month from January:</span>
          <Button size="sm" variant="secondary" onClick={() => raise('amount')}>Sales</Button>
          <Button size="sm" variant="secondary" onClick={() => raise('reach')}>Reach</Button>
          <Button size="sm" variant="secondary" onClick={() => copyJan(['adRatio', 'content'])}>Copy January&apos;s ad % and content</Button>
        </div>
      )}

      <div className="mt-3 overflow-x-auto">
        <table data-keep-table className="w-full" style={{ minWidth: one ? 900 : 200 + brands.length * 150 }}>
          <thead>
            <tr>
              <th className={th}>Month</th>
              {one ? (
                <>
                  <th className={th}>{BASIS_LABEL[basisOf(one.id)]} sales target</th>
                  <th className={th}>About, {basisOf(one.id) === 'gross' ? 'net' : 'gross'}</th>
                  <th className={th}>Last year</th>
                  <th className={th}>Sold</th>
                  <th className={th}>Ads, % of target</th>
                  <th className={th}>Ad budget</th>
                  <th className={th}>Organic reach</th>
                  <th className={th}>Content</th>
                </>
              ) : (
                <>
                  {brands.map((b) => <th key={b.id} className={th}>{b.name}, {basisOf(b.id)}</th>)}
                  <th className={th}>Total, net</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m} className={cn(m === month && 'bg-sunken/60')}>
                <td className={td}>
                  <button type="button" onClick={() => onMonth(m)} aria-pressed={m === month} className="min-h-[36px] font-bold text-ink hover:underline">{monthLabel(m)}{m === thisMonth && <span className="ml-1.5 text-xs font-semibold text-muted">now</span>}</button>
                </td>
                {one ? (() => {
                  const t = at(one.id, m);
                  const d = draft[keyOf(one.id, m)];
                  const other = inFigure(one.id, m, t.basis === 'gross' ? 'net' : 'gross');
                  const ly = actual(one.id, lastYear(m), t.basis);
                  const now = m <= thisMonth ? actual(one.id, m, t.basis) : null;
                  return (
                    <>
                      <td className={td}><NumCell id={`t-${m}`} label={`Sales target, ${monthLabel(m, true)}`} value={t.amount} disabled={!canEdit} dirty={d?.amount !== undefined || !!d?.basis} onChange={(v) => edit([{ brandId: one.id, month: m, amount: v }])} /></td>
                      <td className={cn(td, 'text-muted')} title={fullMoney(other, cur)}>{money(other, cur, mode)}</td>
                      <td className={cn(td, 'text-muted')} title={fullMoney(ly, cur)}>{money(ly, cur, mode)}</td>
                      <td className={td} title={fullMoney(now, cur)}>{now == null ? '' : <>{money(now, cur, mode)}{t.amount ? <span className="ml-1 text-xs text-muted">{Math.round((now / t.amount) * 100)}%</span> : null}</>}</td>
                      <td className={td}><NumCell id={`r-${m}`} label={`Ads percent, ${monthLabel(m, true)}`} suffix="%" narrow value={t.adRatio == null ? null : Math.round(t.adRatio * 10_000) / 100} disabled={!canEdit} dirty={d?.adRatio !== undefined} onChange={(v) => edit([{ brandId: one.id, month: m, adRatio: v == null ? null : Math.min(200, v) / 100 }])} /></td>
                      <td className={cn(td, 'text-muted')}>{t.amount != null && t.adRatio != null ? money(t.amount * t.adRatio, cur, mode) : '–'}</td>
                      <td className={td}><NumCell id={`o-${m}`} label={`Organic reach, ${monthLabel(m, true)}`} value={t.reach} disabled={!canEdit} dirty={d?.reach !== undefined} onChange={(v) => edit([{ brandId: one.id, month: m, reach: v == null ? null : Math.round(v) }])} /></td>
                      <td className={td}><NumCell id={`c-${m}`} label={`Content pieces, ${monthLabel(m, true)}`} narrow value={t.content} disabled={!canEdit} dirty={d?.content !== undefined} onChange={(v) => edit([{ brandId: one.id, month: m, content: v == null ? null : Math.round(v) }])} /></td>
                    </>
                  );
                })() : (
                  <>
                    {brands.map((b) => (
                      <td key={b.id} className={td}><NumCell id={`t-${b.id}-${m}`} label={`${b.name}, ${monthLabel(m, true)}`} value={at(b.id, m).amount} disabled={!canEdit} dirty={draft[keyOf(b.id, m)]?.amount !== undefined} onChange={(v) => edit([{ brandId: b.id, month: m, amount: v }])} /></td>
                    ))}
                    <td className={cn(td, 'font-bold')} title={fullMoney(totalNet(m), cur)}>{totalNet(m) != null ? money(totalNet(m), cur, mode) : (() => {
                      const old = data.totals.find((t) => t.month === m && !t.fromPlan);
                      return old ? <span className="font-semibold text-muted">{money(old.net, cur, mode)} typed earlier</span> : '–';
                    })()}</td>
                  </>
                )}
              </tr>
            ))}
            <tr className="font-bold">
              <td className={td}>Year</td>
              {one ? (() => {
                const add = (f: (m: string) => number | null) => months.reduce((a, m) => a + (f(m) ?? 0), 0);
                const b = basisOf(one.id);
                return (
                  <>
                    <td className={td} title={fullMoney(add((m) => at(one.id, m).amount), cur)}>{money(add((m) => at(one.id, m).amount), cur, mode)}</td>
                    <td className={td}>{money(add((m) => inFigure(one.id, m, b === 'gross' ? 'net' : 'gross')), cur, mode)}</td>
                    <td className={td}>{history ? money(add((m) => actual(one.id, lastYear(m), b)), cur, mode) : '…'}</td>
                    <td className={td}>{history ? money(add((m) => (m <= thisMonth ? actual(one.id, m, b) : 0)), cur, mode) : '…'}</td>
                    <td className={td} />
                    <td className={td}>{money(add((m) => { const t = at(one.id, m); return t.amount != null && t.adRatio != null ? t.amount * t.adRatio : 0; }), cur, mode)}</td>
                    <td className={td}>{add((m) => at(one.id, m).reach).toLocaleString('en-US')}</td>
                    <td className={td}>{add((m) => at(one.id, m).content).toLocaleString('en-US')}</td>
                  </>
                );
              })() : (
                <>
                  {brands.map((b) => <td key={b.id} className={td}>{money(months.reduce((a, m) => a + (at(b.id, m).amount ?? 0), 0), cur, mode)}</td>)}
                  <td className={td}>{money(months.reduce((a, m) => a + (totalNet(m) ?? 0), 0), cur, mode)}</td>
                </>
              )}
            </tr>
          </tbody>
        </table>
      </div>
      {one && (
        <p className="mt-2 text-xs text-muted">
          {data.keepRates[one.id] != null
            ? `Gross is every order placed, before discounts. Net is what stays after discounts, cancelled and returned orders: ${Math.round((data.keepRates[one.id] as number) * 100)}% of gross for ${one.name} over three settled months.`
            : 'Gross is every order placed, before discounts. Net is what stays after discounts, cancelled and returned orders.'}
        </p>
      )}

      {dirty > 0 && (
        <div className="animate-rise sticky bottom-3 z-20 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ink px-4 py-3 text-surface shadow-lg">
          <span className="text-sm font-semibold">{dirty} {dirty === 1 ? 'month' : 'months'} changed, not saved yet</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => setDraft({})} className="min-h-[36px] rounded-lg px-3 text-sm font-semibold opacity-80 hover:opacity-100">Discard</button>
            <Button size="sm" loading={saving} onClick={() => void save()}>Save targets</Button>
          </span>
        </div>
      )}

      <ConfirmDialog
        open={ask} onCancel={() => setAsk(false)} onConfirm={() => void save(true)} busy={saving}
        title="Replace the earlier target?" confirmLabel="Replace"
        message={`A target for the whole workspace was typed earlier. It becomes the sum of your brands, and Growth and Dashboard follow it. ${replaced.map((t) => `${monthLabel(t.month, true)}: ${fullMoney(t.net, cur)} becomes ${fullMoney(totalNet(t.month), cur)}`).join('. ')}.`}
      />
      <Modal
        open={needRate} onClose={() => setNeedRate(false)} title="How much of gross stays?"
        footer={<Button loading={saving} onClick={() => { const v = Number(rateFor); if (v >= 5 && v <= 100) void save(false, v / 100); else toast.error('Type a number from 5 to 100.'); }}>Save targets</Button>}
      >
        <p className="text-sm text-muted">There is too little sales history to know how much of gross sales stays after discounts, cancels and returns. Type your best guess in percent.</p>
        <input aria-label="Percent of gross that stays" inputMode="numeric" value={rateFor} onChange={(e) => setRateFor(e.target.value)} placeholder="75" className="mt-3 block w-28 rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink" />
      </Modal>
    </Card>
  );
}
