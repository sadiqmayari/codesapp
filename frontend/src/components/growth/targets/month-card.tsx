'use client';

import { cn } from '@/lib/utils';
import { fullMoney, money } from '@/lib/format-number';
import { BASIS_LABEL, monthLabel, type PlanMonth } from '@/lib/growth-plan';
import { useGrowth } from '@/components/growth/growth-filters';
import { Card } from '@/components/ui/card';

const STATUS = {
  on_track: ['On track', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'],
  at_risk: ['At risk', 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'],
  off_track: ['Off track', 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'],
} as const;

const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Where the month stands against the target, day by day. */
export function MonthCard({ m, name }: { m: PlanMonth; name: string }) {
  const { mode } = useGrowth();
  const cur = m.currency;
  const f = (v: number | null | undefined) => money(v ?? null, cur, mode);
  const label = `${BASIS_LABEL[m.basis]} sales`;
  const behind = m.expectedByNow != null ? m.expectedByNow - m.upToYesterday : null;
  const max = Math.max(1, ...m.days.map((d) => Math.max(d.value ?? 0, (m.target ?? 0) * d.share)));
  const today = m.days.reduce((a, d) => (d.value != null ? d.date : a), '');
  const near = m.expectedByNow ? Math.abs(behind ?? 0) / m.expectedByNow < 0.03 : false;

  const head =
    m.target == null ? `No target for ${monthLabel(m.month, true)}`
    : m.state === 'ahead' ? `${f(m.target)} to reach in ${monthLabel(m.month, true)}`
    : m.state === 'done' ? `${Math.round((m.soFar / m.target) * 100)}% of the target reached`
    : m.shareDone === 0 ? `Day 1 of ${m.days.length}`
    : near ? 'On the daily pace'
    : (behind as number) > 0 ? `${f(behind)} behind the daily pace` : `${f(-(behind as number))} ahead of the daily pace`;

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-muted">{name}, {monthLabel(m.month, true)}</p>
          <h2 className="mt-0.5 text-2xl font-extrabold tracking-tight text-ink">{head}</h2>
        </div>
        {m.pacing && <span className={cn('rounded-full px-2.5 py-1 text-xs font-bold', STATUS[m.pacing.status][1])}>{STATUS[m.pacing.status][0]}</span>}
      </div>
      {!m.complete && m.target != null && <p className="mt-1 text-sm text-muted">Not every brand has a target for this month yet, so this is only part of it.</p>}

      {m.state !== 'ahead' && (
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          <Fig k={`${label} so far`} v={f(m.soFar)} title={fullMoney(m.soFar, cur)} />
          <Fig k="Target" v={f(m.target)} title={fullMoney(m.target, cur)} />
          {m.state === 'running' && <Fig k="Likely month end" v={f(m.projected?.p50)} note={m.projected ? `${f(m.projected.p10)} to ${f(m.projected.p90)}` : undefined} />}
          {m.pacing && <Fig k="Needed a day" v={f(m.pacing.needPerDay)} note={`Last 7 days ${f(m.pacing.recentPerDay)}`} />}
        </dl>
      )}

      <div className="mt-4 flex h-32 items-end gap-[3px]" role="img" aria-label={`${label} per day against each day's share of the target`}>
        {m.days.map((d) => {
          const due = (m.target ?? 0) * d.share;
          return (
            <span key={d.date} className="relative flex h-full flex-1 items-end" title={`${dayLabel(d.date)}: ${d.value != null ? fullMoney(d.value, cur) : 'to come'}${m.target ? `, share ${fullMoney(due, cur)}` : ''}`}>
              {d.value != null && <i className={cn('block w-full rounded-t-sm', d.date === today && m.state === 'running' ? 'bg-brand-300' : m.target && d.value < due * 0.95 ? 'bg-amber-400' : 'bg-brand-500')} style={{ height: `${(d.value / max) * 100}%` }} />}
              {m.target != null && <u className={cn('absolute inset-x-0 h-[3px]', d.value != null ? 'bg-ink' : 'bg-line')} style={{ bottom: `${(due / max) * 98}%` }} />}
            </span>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted"><span>1</span><span>{Math.ceil(m.days.length / 2)}</span><span>{m.days.length}</span></div>
      <p className="mt-2 text-xs text-muted">
        {m.target != null && 'Lines are each day’s fair share of the target, from how your weekdays usually sell. '}
        {m.state === 'running' && m.basis === 'net' && 'Returns still to come are already taken off at the usual rate.'}
      </p>
    </Card>
  );
}

function Fig({ k, v, note, title }: { k: string; v: string; note?: string; title?: string }) {
  return (
    <div title={title}>
      <dt className="text-xs font-semibold text-muted">{k}</dt>
      <dd className="text-lg font-extrabold tabular-nums text-ink">{v}</dd>
      {note && <dd className="text-xs text-muted">{note}</dd>}
    </div>
  );
}

/** What the target asks for, beside what the brand has done before. */
export function NeedsCard({ m }: { m: PlanMonth }) {
  const { mode } = useGrowth();
  const cur = m.currency;
  const f = (v: number | null | undefined) => money(v ?? null, cur, mode);
  const x = m.needs;
  if (m.target == null) return null;
  const tall = x.best && m.targetGross && m.targetGross > x.best.gross * 1.3 ? Math.round((m.targetGross / x.best.gross - 1) * 100) : null;
  return (
    <Card className="p-4">
      <h2 className="text-base font-bold text-ink">What {monthLabel(m.month, true)} needs</h2>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        {x.orders != null && <Fig k="Orders" v={x.orders.toLocaleString('en-US')} note={`${Math.ceil(x.orders / x.daysInMonth).toLocaleString('en-US')} a day, at ${f(x.perOrder)} each`} />}
        {x.adBudget != null && <Fig k="Ad budget" v={f(x.adBudget)} note={m.state === 'ahead' ? `${f(x.adBudget / x.daysInMonth)} a day` : `${f(m.ads.total)} spent`} title={fullMoney(x.adBudget, cur)} />}
        {x.reach != null && <Fig k="Organic reach" v={x.reach.toLocaleString('en-US')} />}
        {x.content != null && <Fig k="Content pieces" v={x.content.toLocaleString('en-US')} note={`${Math.ceil(x.content / x.daysInMonth)} a day`} />}
      </dl>
      <p className="mt-3 text-sm text-muted">
        {x.lastMonth && <>{monthLabel(x.lastMonth.month, true)}: {f(x.lastMonth[m.basis])}. </>}
        {x.lastYear && <>{monthLabel(x.lastYear.month, true)}: {f(x.lastYear[m.basis])}.</>}
      </p>
      {tall != null && x.best && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
          This is {tall}% above the best of the last months, {f(x.best.gross)} gross in {monthLabel(x.best.month, true)}.
        </p>
      )}
    </Card>
  );
}
