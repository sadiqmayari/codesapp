'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { fullMoney, money, useNumberMode } from '@/lib/format-number';
import { monthLabel } from '@/lib/growth-plan';
import { dayText, rangeText } from '@/lib/marketing-calendar';
import { PART_LABEL, reviewApi, type PlanActions, type PlanGap, type Reason, type Review } from '@/lib/marketing-review';
import { useToast } from '@/components/toast';
import { blockedModuleFor, lockedAccessFor } from '@/components/app-shell/nav-config';
import { ErrorNote } from '@/components/growth/ui';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SkeletonCards } from '@/components/ui/skeleton';
import { ActionsCard, type ActionDraft } from './actions';

const pc = (v: number) => `${Math.round(v * 100)}%`;
const change = (now: number, was: number) => (was > 0 ? `${now >= was ? '+' : ''}${Math.round((now / was - 1) * 100)}%` : null);

/** This week: where the month stands, why, what needs a person, and who does it. */
export function ReviewView() {
  const toast = useToast();
  const { user } = useAuth();
  const mode = useNumberMode()[0];
  const [week, setWeek] = useState('');
  const [d, setD] = useState<Review | null>(null);
  const [acts, setActs] = useState<PlanActions | null>(null);
  const [draft, setDraft] = useState<ActionDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setD(null);
    reviewApi.get(week || undefined).then((r) => { if (live) { setD(r); setError(null); } }).catch((e) => live && setError(e instanceof ApiError ? e.userMessage : 'Could not load the review.'));
    return () => { live = false; };
  }, [week]);
  const loadActs = useCallback(() => reviewApi.actions().then(setActs).catch((e) => toast.error(e instanceof ApiError ? e.userMessage : 'Could not load the actions.')), [toast]);
  useEffect(() => { void loadActs(); }, [loadActs]);

  if (error) return <ErrorNote message={error} />;
  const open = (path: string) => (lockedAccessFor(user?.role)?.allowed(path.split('?')[0]) ?? true) && !blockedModuleFor(path.split('?')[0], user?.company?.modules);
  const taken = new Set(acts?.rows.filter((a) => !a.doneAt && a.sourceKey).map((a) => a.sourceKey));
  const all = d?.gaps.find((g) => g.brandId === 0);
  const brands = d?.gaps.filter((g) => g.brandId !== 0) ?? [];
  const n = d?.numbers;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        {!d || !n ? <SkeletonCards count={3} /> : (
          <>
            <Card className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 className="text-lg font-bold text-ink">{d.stored ? `Week of ${dayText(d.stored)}` : 'This week'}</h2>
                {d.past.length > 0 && (
                  <select aria-label="Which review" value={week} onChange={(e) => setWeek(e.target.value)} className="h-10 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink">
                    <option value="">Now</option>{d.past.map((p) => <option key={p} value={p}>Sent {dayText(p)} {p.slice(0, 4)}</option>)}
                  </select>
                )}
              </div>
              <p className="mt-1 max-w-[65ch] text-base text-ink">{d.summary}</p>
              <p className="mt-4 text-xs text-muted">Last week, {rangeText(d.week.from, d.week.to)}, against the week before</p>
              <dl className="mt-1 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
                {d.seesMoney && <Num k="Gross sales" v={money(n.sales, d.currency, mode)} title={fullMoney(n.sales, d.currency)} c={change(n.sales, n.salesWas)} />}
                <Num k="Orders" v={n.orders.toLocaleString('en-US')} c={change(n.orders, n.ordersWas)} />
                <Num k="First-time buyers" v={n.newCustomers.toLocaleString('en-US')} c={change(n.newCustomers, n.newCustomersWas)} />
                {d.seesMoney && <Num k="Ad spend" v={money(n.ads, d.currency, mode)} title={fullMoney(n.ads, d.currency)} c={change(n.ads, n.adsWas)} plain />}
              </dl>
            </Card>

            {all && all.expected > 0 && (
              <Card className="p-4">
                <h2 className="text-base font-bold text-ink">{monthLabel(d.month, true)}: {d.running ? 'sales against the daily pace' : 'sales against the target'}</h2>
                <GapTable list={brands.length > 1 ? [all, ...brands] : [{ ...all, name: 'Sales' }]} d={d} />
                <p className="mt-2 text-xs text-muted">{all.basis === 'gross' ? 'Gross sales.' : d.running ? 'Net sales, with returns still to come counted at their usual share.' : 'Net sales.'} The parts add up to the difference.</p>
              </Card>
            )}

            <Card className="overflow-hidden">
              <h2 className="p-4 pb-2 text-base font-bold text-ink">What needs attention</h2>
              <ul className="divide-y divide-line">
                {d.reasons.map((r) => (
                  <li key={r.key} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3">
                    <i aria-hidden className={cn('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', r.tone === 'bad' ? 'bg-red-500' : r.tone === 'warn' ? 'bg-amber-400' : 'bg-line')} />
                    <span className="min-w-0 flex-1 basis-64 text-sm text-ink">
                      {r.text}
                      {r.amount != null && Math.abs(r.amount) >= 1 && <span className="ml-1.5 whitespace-nowrap font-semibold text-muted" title={fullMoney(Math.abs(r.amount), d.currency)}>{money(Math.abs(r.amount), d.currency, mode)}</span>}
                      <span className="mt-0.5 flex flex-wrap gap-x-4">
                        {r.links.filter((l) => open(l.href)).map((l) => <Link key={l.href} href={l.href} className="inline-flex min-h-[32px] items-center text-sm font-semibold text-muted underline hover:text-ink">{l.label}</Link>)}
                      </span>
                    </span>
                    {acts?.canEdit && !d.stored && (taken.has(r.key)
                      ? <span className="py-1.5 text-xs font-semibold text-muted max-sm:ml-[22px]">On the list</span>
                      : <Button size="sm" variant="secondary" className="max-sm:ml-[22px]" onClick={() => setDraft(fromReason(r))}><Plus size={14} /> Action</Button>)}
                  </li>
                ))}
                {!d.reasons.length && <li className="px-4 pb-4 text-sm text-muted">Nothing right now.</li>}
              </ul>
            </Card>

            {d.rivals.length > 0 && (
              <Card className="p-4">
                <h2 className="text-base font-bold text-ink">Competitors last week</h2>
                <ul className="mt-1 divide-y divide-line">{d.rivals.map((r) => <li key={r.name} className="py-2 text-sm text-ink"><b>{r.name}</b> {r.title}</li>)}</ul>
                {open('/competitors') && <Link href="/competitors" className="inline-flex min-h-[32px] items-center text-sm font-semibold text-muted underline hover:text-ink">All changes</Link>}
              </Card>
            )}
          </>
        )}
      </div>

      <div className="space-y-4 lg:sticky lg:top-4">
        <ActionsCard d={acts} draft={draft} onDraft={setDraft} onChanged={loadActs} />
        {d && d.next.length > 0 && (
          <Card className="p-4">
            <h2 className="text-base font-bold text-ink">Campaigns, next two weeks</h2>
            <ul className="mt-1 divide-y divide-line">
              {d.next.map((e) => <li key={e.id}><Link href={`/marketing-plan?event=${e.id}`} className="flex min-h-[44px] items-center justify-between gap-3 text-sm hover:underline"><span className="font-semibold text-ink">{e.title}</span><span className="shrink-0 text-muted">{e.inDays <= 0 ? 'Running' : rangeText(e.from, e.to)}</span></Link></li>)}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}

const fromReason = (r: Reason): ActionDraft => ({ id: null, text: '', userId: null, dueOn: null, reason: r.text, sourceKey: r.key });

function Num({ k, v, c, title, plain }: { k: string; v: string; c: string | null; title?: string; plain?: boolean }) {
  return (
    <div title={title}>
      <dt className="text-xs font-semibold text-muted">{k}</dt>
      <dd className="text-lg font-extrabold tabular-nums text-ink">{v}{c && <span className={cn('ml-1.5 text-xs font-bold', plain ? 'text-muted' : c.startsWith('-') ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400')}>{c}</span>}</dd>
    </div>
  );
}

/** Due, sold and the parts of the difference, one column per brand. */
function GapTable({ list, d }: { list: PlanGap[]; d: Review }) {
  const mode = useNumberMode()[0];
  const amount = (v: number) => (d.seesMoney ? money(v, d.currency, mode) : pc(v));
  const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${amount(Math.abs(v))}`;
  const parts = list.reduce((a, g) => (g.parts.length > a.length ? g.parts : a), list[0].parts).map((p) => p.key);
  const row = 'border-t border-line py-2 pr-2 text-sm';
  const num = 'whitespace-nowrap border-t border-line py-2 pl-2 text-right text-sm tabular-nums sm:pl-4';
  return (
    <div className="mt-2 overflow-x-auto">
      <table data-keep-table className="w-full">
        <thead><tr><th className="py-1.5" />{list.map((g) => <th key={g.brandId} className="py-1.5 pl-4 text-right text-xs font-semibold text-muted">{g.name}</th>)}</tr></thead>
        <tbody>
          <tr><td className={cn(row, 'text-ink')}>{d.running ? 'Due by now' : 'Target'}</td>{list.map((g) => <td key={g.brandId} className={cn(num, 'text-ink')}>{amount(g.expected)}</td>)}</tr>
          <tr><td className={cn(row, 'text-ink')}>Sold</td>{list.map((g) => <td key={g.brandId} className={cn(num, 'text-ink')}>{amount(g.actual)}</td>)}</tr>
          <tr><td className={cn(row, 'font-bold text-ink')}>Difference</td>{list.map((g) => { const v = d.seesMoney ? g.gap : g.actual - g.expected; return <td key={g.brandId} className={cn(num, 'font-bold', v < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400')}>{signed(v)}</td>; })}</tr>
          {parts.map((k) => <tr key={k}><td className={cn(row, 'pl-4 text-muted')}>{PART_LABEL[k]}</td>{list.map((g) => { const p = g.parts.find((x) => x.key === k); return <td key={g.brandId} className={cn(num, 'text-muted')}>{p ? signed(p.value) : '–'}</td>; })}</tr>)}
        </tbody>
      </table>
    </div>
  );
}
