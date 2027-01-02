'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Lock } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { cn, fmtDate } from '@/lib/utils';
import { fullMoney, money, useNumberMode } from '@/lib/format-number';
import { monthLabel } from '@/lib/growth-plan';
import { KPI_LABEL, marketingPlanApi, PLAN_BASIS_LABEL, REACH_LABEL, type Kpi, type KpiScore, type Line, type MetaReach, type ReachSource, type Scorecard, type ScoreMonth } from '@/lib/marketing-plan';
import { setContentBrand } from '@/lib/content';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/modal';
import { NumCell, td, th } from '@/components/growth/targets/parts';

const pc = (v: number | null | undefined) => (v == null ? '–' : `${Math.round(v * 100)}%`);
const PILL = {
  hit: ['Hit', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300', 'bg-brand-500'],
  close: ['Close', 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300', 'bg-amber-400'],
  miss: ['Miss', 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300', 'bg-red-500'],
} as const;
const QUIET = 'bg-sunken text-muted';
const SOURCE: Record<Kpi, string> = {
  sales: 'From orders', reach: 'From Instagram and Facebook, or typed', content: 'First approved on the Content board', ratio: 'Lower is better', budget: 'Ads, PR and content creation', learning: 'From the Learnings tab',
};

/** One year of the scorecard: month strip, the six goals of the picked month and their details. */
function exportYear(d: Scorecard) {
  const n = (v: number | null) => (v == null ? null : Math.round(v * 10_000) / 10_000);
  downloadCsv(`scorecard-${d.year}.csv`, [
    ['Month', 'State', 'Goal', 'Weight', 'Target', 'Result', 'Achieved', 'Hit / Close / Miss', 'Month score'],
    ...d.months.flatMap((m) => m.kpis.map((k) => [m.month, m.state === 'done' ? (m.locked ? 'closed' : 'finished') : m.state, KPI_LABEL[k.kpi], d.weights[k.kpi], n(k.target), n(k.actual), n(k.achieved), k.result, n(m.score)])),
  ]);
}

export function ScorecardView({ d, month, onMonth, onChanged, onLearnings }: { d: Scorecard; month: string; onMonth: (m: string) => void; onChanged: () => void; onLearnings: () => void }) {
  const [open, setOpen] = useState<Kpi | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const m = d.months.find((x) => x.month === month) ?? d.months[0];
  const running = m.state === 'running';
  const days = new Date(Date.UTC(Number(m.month.slice(0, 4)), Number(m.month.slice(5, 7)), 0)).getUTCDate();
  const today = Number(d.today.slice(8, 10));

  const setMonthOpen = async (reopen: boolean) => {
    setBusy(true);
    try {
      await marketingPlanApi.setMonth(m.month, reopen);
      toast.success(reopen ? 'Month opened again' : 'Month closed');
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not change the month.');
    } finally {
      setBusy(false);
      setAskOpen(false);
    }
  };

  const head = running ? 'So far' : m.score == null ? '–' : pc(m.score);
  const say = running
    ? `Day ${today} of ${days}. The month is scored when it ends.`
    : m.state === 'ahead' ? 'Not started yet.'
    : m.score == null ? 'No targets or results for this month.'
    : `${m.hits} of ${m.scored} goals hit.`;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <Card className="p-4">
          <p className="text-sm font-semibold text-muted">{monthLabel(m.month, true)}</p>
          <p className={cn('mt-1 font-extrabold leading-none tracking-tight text-ink', running ? 'text-4xl' : 'text-7xl')}>{head}</p>
          <p className="mt-2 text-sm text-ink">{say}</p>
          {m.locked && (
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
              <Lock size={12} /> Closed {fmtDate(m.locked.at)}.{m.locked.salesNow != null && ` Sales are ${fullMoney(m.locked.salesNow, d.currency)} now.`}
              {d.can.settings && <button type="button" onClick={() => setAskOpen(true)} className="min-h-[32px] font-semibold underline">Open again</button>}
            </p>
          )}
          {!m.locked && m.reopened && d.can.settings && <Button size="sm" variant="secondary" className="mt-2" loading={busy} onClick={() => void setMonthOpen(false)}>Close this month</Button>}
          <div className="mt-4">
            <div className="flex justify-between text-sm"><span className="font-bold text-ink">Year done {pc(d.year_.done)}</span><span className="text-muted">Plan by now {pc(d.year_.plan)}</span></div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-sunken"><i className="block h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, d.year_.done * 100)}%` }} /></div>
          </div>
        </Card>
        <Card className="p-4">
          <p className="text-sm font-semibold text-muted">Score by month</p>
          <div className="mt-3 grid h-40 grid-cols-12 items-end gap-1">
            {d.months.map((x) => (
              <button key={x.month} type="button" aria-pressed={x.month === m.month} aria-label={`${monthLabel(x.month, true)}${x.score != null ? `, ${pc(x.score)}` : ''}`} onClick={() => onMonth(x.month)}
                className={cn('flex h-full flex-col items-center justify-end gap-1 rounded text-xs font-semibold', x.month === m.month ? 'text-ink' : 'text-muted hover:text-ink')}>
                <span className="text-sm font-extrabold tabular-nums">{x.score != null ? Math.round(x.score * 100) : x.state === 'running' ? 'now' : ''}</span>
                <i className={cn('block w-full rounded-t', x.month === m.month ? 'bg-ink' : 'bg-line')} style={{ height: x.score != null ? `${x.score * 68}%` : 4 }} />
                <span className="max-sm:h-8 max-sm:rotate-180 max-sm:text-right max-sm:[writing-mode:vertical-rl]">{monthLabel(x.month)}</span>
              </button>
            ))}
          </div>
        </Card>
      </div>

      <Card className="divide-y divide-line overflow-hidden">
        {m.kpis.map((k) => (
          <GoalRow key={k.kpi} k={k} d={d} m={m} open={open === k.kpi} onToggle={() => setOpen(open === k.kpi ? null : k.kpi)} due={running && (k.kpi === 'sales' || k.kpi === 'content' || k.kpi === 'reach') ? (today - 1) / days : null}>
            <Detail kpi={k.kpi} d={d} m={m} onChanged={onChanged} onLearnings={onLearnings} />
          </GoalRow>
        ))}
        {!m.kpis.length && <p className="p-6 text-center text-sm text-muted">No sales target in {d.year} yet.</p>}
      </Card>
      <p className="text-xs text-muted">
        Sales are {PLAN_BASIS_LABEL[d.basis].toLowerCase()}. A goal without data stays out of the score.
        {d.can.targets && <> <Link href="/marketing-plan?tab=targets" className="font-semibold underline">Change targets</Link></>} <button type="button" onClick={() => exportYear(d)} className="min-h-[32px] font-semibold underline">Download the year (CSV)</button>
      </p>

      <ConfirmDialog open={askOpen} title={`Open ${monthLabel(m.month, true)} again?`} message="Results can change again and the score is worked out from today's numbers until you close the month." confirmLabel="Open again" busy={busy} onCancel={() => setAskOpen(false)} onConfirm={() => void setMonthOpen(true)} />
    </div>
  );
}

function GoalRow({ k, d, m, open, onToggle, due, children }: { k: KpiScore; d: Scorecard; m: ScoreMonth; open: boolean; onToggle: () => void; due: number | null; children: React.ReactNode }) {
  const mode = useNumberMode()[0];
  const running = m.state === 'running';
  const show = (v: number | null) => (v == null ? '–' : k.kpi === 'ratio' ? pc(v) : k.kpi === 'sales' || k.kpi === 'budget' ? money(v, d.currency, mode) : Math.round(v).toLocaleString('en-US'));
  const hidden = !d.seesMoney && (k.kpi === 'sales' || k.kpi === 'budget');
  const pill = running && k.achieved != null ? (['So far', QUIET, 'bg-brand-300'] as const) : k.result ? PILL[k.result] : (['Pending', QUIET, 'bg-line'] as const);
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={onToggle} data-no-press className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3.5 text-left hover:bg-sunken/60 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_64px_76px_16px]">
        <span className="min-w-0">
          <span className="text-base font-bold text-ink">{KPI_LABEL[k.kpi]}</span> <span className="text-xs text-muted">{pc(d.weights[k.kpi])} of the score</span>
          <span className="block text-xs text-muted">{SOURCE[k.kpi]}{d.owners[k.kpi] ? `, ${d.owners[k.kpi]}` : ''}</span>
        </span>
        <span className="order-3 col-span-2 text-sm text-ink lg:order-none lg:col-span-1">
          {hidden ? <span className="text-muted">Amounts hidden</span> : <><b className="tabular-nums">{show(k.actual)}</b> <span className="text-muted">of {show(k.target)}</span></>}
          {due != null && k.achieved != null && <span className="block text-xs text-muted">{pc(due)} of the month has passed</span>}
        </span>
        <span className="order-4 col-span-2 h-2.5 overflow-hidden rounded-full bg-sunken lg:order-none lg:col-span-1"><i className={cn('block h-full rounded-full', pill[2])} style={{ width: `${Math.min(1, k.achieved ?? 0) * 100}%` }} /></span>
        <span className="order-1 text-right text-2xl font-extrabold tabular-nums text-ink lg:order-none">{pc(k.achieved)}</span>
        <span className={cn('order-5 w-fit rounded-md px-2 py-1 text-xs font-bold lg:order-none', pill[1])}>{pill[0]}</span>
        <ChevronDown size={16} className={cn('hidden text-muted transition-transform lg:block', open && 'rotate-180')} />
      </button>
      {open && <div className="animate-fade-in border-t border-line bg-sunken/50 px-4 py-4">{children}</div>}
    </div>
  );
}

const LINE_LABEL = { ads: 'Ads', pr: 'PR', creative: 'Content creation' } as const;

function Detail({ kpi, d, m, onChanged, onLearnings }: { kpi: Kpi; d: Scorecard; m: ScoreMonth; onChanged: () => void; onLearnings: () => void }) {
  const toast = useToast();
  const mode = useNumberMode()[0];
  const f = (v: number | null | undefined) => money(v ?? null, d.currency, mode);
  const name = (id: number | null) => d.brands.find((b) => b.id === id)?.name ?? 'Brand';
  const rows = m.brands.length ? m.brands : [{ id: d.brandId, kpis: m.kpis, made: m.made }];
  const of = (r: { kpis: KpiScore[] }, k: Kpi) => r.kpis.find((x) => x.kpi === k);
  const closed = !!m.locked || m.state === 'ahead';
  const put = async (brandId: number, line: Line, value: number | null) => {
    try {
      await marketingPlanApi.setResult({ month: m.month, brandId, line, value });
      toast.success('Saved');
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save.');
      onChanged();
    }
  };
  const table = (heads: string[], body: React.ReactNode) => (
    <div className="overflow-x-auto"><table data-keep-table className="w-full max-w-2xl"><thead><tr>{heads.map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead><tbody>{body}</tbody></table></div>
  );

  if (kpi === 'learning') return <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink"><span>{d.brandId ? 'Learnings count for the whole workspace, not for one brand.' : 'A learning counts once it says how it was applied.'}</span><Button size="sm" variant="secondary" onClick={onLearnings}>Open learnings</Button></div>;

  if (kpi === 'sales') {
    return table(d.seesMoney ? ['Brand', 'Target', 'Actual', 'Achieved'] : ['Brand', 'Achieved'], rows.map((r) => {
      const k = of(r, 'sales');
      return <tr key={r.id}><td className={td}>{name(r.id)}</td>{d.seesMoney && <><td className={td} title={fullMoney(k?.target, d.currency)}>{f(k?.target)}</td><td className={td} title={fullMoney(k?.actual, d.currency)}>{f(k?.actual)}</td></>}<td className={td}>{pc(k?.achieved)}</td></tr>;
    }));
  }
  if (kpi === 'reach') {
    return (
      <>
        {table(['Brand', 'Target', 'Reach', 'Achieved'], rows.map((r) => {
          const k = of(r, 'reach');
          return (
            <tr key={r.id}><td className={td}>{name(r.id)}</td><td className={td}>{k?.target == null ? '–' : k.target.toLocaleString('en-US')}</td>
              <td className={cn(td, 'w-40')}>{d.can.typeReach && !closed ? <NumCell id={`reach-${m.month}-${r.id}`} label={`Organic reach, ${name(r.id)}`} value={k?.actual ?? null} onChange={(v) => void put(r.id, 'reach', v)} /> : k?.actual == null ? '–' : k.actual.toLocaleString('en-US')}</td>
              <td className={td}>{pc(k?.achieved)}</td></tr>
          );
        }))}
        <p className="mt-2 text-xs text-muted">{d.reachSource === 'typed' ? 'Typed by hand.' : `Counted from Meta: ${REACH_LABEL[d.reachSource].toLowerCase()}. A number typed here replaces it; empty brings it back.`}</p>
        {m.state !== 'ahead' && <FromMeta month={m.month} source={d.reachSource} canChoose={d.can.settings} />}
      </>
    );
  }
  if (kpi === 'content') {
    return (
      <>
        {table(['Brand', 'Statics', 'Videos', 'Total', 'Target'], rows.map((r) => (
          <tr key={r.id}><td className={td}>{name(r.id)}</td><td className={td}>{r.made?.image ?? '–'}</td><td className={td}>{r.made?.video ?? '–'}</td><td className={cn(td, 'font-bold')}>{of(r, 'content')?.actual ?? '–'}</td><td className={td}>{of(r, 'content')?.target ?? '–'}</td></tr>
        )))}
        {m.made == null ? <p className="mt-2 text-xs text-muted">The Content board is not switched on for this workspace.</p> : m.made.noBrand > 0 && !d.brandId && <Unbranded month={m.month} count={m.made.noBrand} brands={d.brands} onChanged={onChanged} />}
      </>
    );
  }
  if (!d.seesMoney) return <p className="text-sm text-muted">Amounts are for owner, admin and marketer.</p>;
  if (kpi === 'ratio') return table(['', 'Amount'], <><tr><td className={td}>Ad spend</td><td className={td} title={fullMoney(m.ads, d.currency)}>{f(m.ads)}</td></tr><tr><td className={td}>Sales, {PLAN_BASIS_LABEL[d.basis].toLowerCase()}</td><td className={td} title={fullMoney(m.sales, d.currency)}>{f(m.sales)}</td></tr></>);

  const lines = m.lines.filter((l) => l.line !== 'ads' || l.brandId != null || d.brandId || (l.spent ?? 0) > 0);
  return (
    <>
      {table(['Line', 'Budget', 'Spent'], lines.map((l) => (
        <tr key={`${l.line}${l.brandId ?? ''}`}>
          <td className={td}>{l.line === 'ads' ? (l.brandId != null ? `Ads, ${name(l.brandId)}` : 'Ads not tied to a brand') : LINE_LABEL[l.line]}</td>
          <td className={td} title={fullMoney(l.budget, d.currency)}>{f(l.budget)}</td>
          <td className={cn(td, 'w-40')}>
            {l.line !== 'ads' && d.can.typeAll && !closed && !d.brandId ? <NumCell id={`${l.line}-${m.month}`} label={`${LINE_LABEL[l.line]} spent`} value={l.spent == null ? null : Math.round(l.spent)} onChange={(v) => void put(0, l.line, v)} /> : <span title={fullMoney(l.spent, d.currency)}>{f(l.spent)}</span>}
          </td>
        </tr>
      )))}
      <p className="mt-2 text-xs text-muted">Under budget keeps full points while the sales target is hit. PR and content costs come from Expenses; empty means nothing is recorded, and then the line is left out on both sides.</p>
    </>
  );
}

/** All three ways Meta counts a month, so an owner can see which one the target means. */
function FromMeta({ month, source, canChoose }: { month: string; source: ReachSource; canChoose: boolean }) {
  const [r, setR] = useState<MetaReach | null>(null);
  useEffect(() => {
    let live = true;
    setR(null);
    marketingPlanApi.reach(month).then((x) => live && setR(x)).catch(() => undefined);
    return () => { live = false; };
  }, [month]);
  if (!r) return null;
  if (!r.connected) return <p className="mt-2 text-xs text-muted">Connect Facebook and Instagram in Settings to read it from there.</p>;
  if (!r.rows.length) return <p className="mt-2 text-xs text-muted">Nothing read from Meta for this month yet. The first reading takes a few minutes.</p>;
  const n = (v: number | null) => (v == null ? '–' : v.toLocaleString('en-US'));
  const cols = (['reach', 'views', 'accounts'] as const);
  const total = (k: (typeof cols)[number]) => { const v = r.rows.map((x) => x[k]).filter((x): x is number => x != null); return v.length ? v.reduce((a, x) => a + x, 0) : null; };
  const errors = r.rows.map((x) => x.error).filter((e, i, a): e is string => !!e && a.indexOf(e) === i);
  return (
    <div className="mt-5">
      <h4 className="text-sm font-bold text-ink">What Meta counts</h4>
      <div className="overflow-x-auto">
        <table data-keep-table className="w-full" style={{ minWidth: 460 }}>
          <thead><tr><th className={th}>Account</th>{cols.map((k) => <th key={k} className={cn(th, source === k && 'text-ink')}>{REACH_LABEL[k]}{source === k && ', used'}</th>)}</tr></thead>
          <tbody>
            {r.rows.map((x) => <tr key={`${x.pageId}${x.platform}`}><td className={td}>{x.name}<span className="block text-xs text-muted">{x.platform === 'instagram' ? 'Instagram' : 'Facebook'}</span></td>{cols.map((k) => <td key={k} className={td}>{n(x[k])}</td>)}</tr>)}
            <tr><td className={cn(td, 'font-bold')}>Together</td>{cols.map((k) => <td key={k} className={cn(td, 'font-bold')}>{n(total(k))}</td>)}</tr>
          </tbody>
        </table>
      </div>
      {errors.map((e) => <p key={e} role="alert" className="mt-2 text-sm font-semibold text-red-600 dark:text-red-400">{e}</p>)}
      <p className="mt-2 text-xs text-muted">Facebook gives no number of people without ads. Someone who saw a reel and a story counts twice. In a month of 31 days Meta leaves out the first day for people.{canChoose && ' Choose which one counts in Settings.'}</p>
    </div>
  );
}

/** Approved pieces without a brand: say it here instead of opening each one. */
function Unbranded({ month, count, brands, onChanged }: { month: string; count: number; brands: Scorecard['brands']; onChanged: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<Array<{ id: number; title: string }> | null>(null);
  return (
    <div className="mt-3 text-sm">
      {!rows ? (
        <button type="button" className="min-h-[36px] font-semibold text-ink underline" onClick={() => marketingPlanApi.unbranded(month).then(setRows).catch(() => toast.error('Could not load the pieces.'))}>{count} {count === 1 ? 'piece has' : 'pieces have'} no brand. They count in the total only.</button>
      ) : (
        <ul className="max-w-2xl divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2">
              <Link href={`/content/${r.id}`} className="min-w-0 truncate font-semibold text-ink hover:underline">{r.title}</Link>
              <select aria-label={`Brand of ${r.title}`} defaultValue="" onChange={(e) => { const v = Number(e.target.value); if (v) setContentBrand(r.id, v).then(() => { setRows((x) => (x ?? []).filter((y) => y.id !== r.id)); onChanged(); }).catch((err) => toast.error(err instanceof ApiError ? err.userMessage : 'Could not save.')); }} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink">
                <option value="">Brand</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </li>
          ))}
          {!rows.length && <li className="py-2 text-muted">All done.</li>}
        </ul>
      )}
    </div>
  );
}
