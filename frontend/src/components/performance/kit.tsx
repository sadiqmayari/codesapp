'use client';

import { useMemo, useState } from 'react';
import { Flame } from 'lucide-react';
import {
  cn,
  getActiveTimeZone,
  zonedDayRange,
  zonedLastWeekRange,
  zonedMonthRange,
  zonedPresetRange,
  zonedTodayRange,
  zonedWeekRange,
  zonedYesterdayRange,
} from '@/lib/utils';
import { CountUp } from '@/components/motion/count-up';

/** Small line sparkline (no axes). */
export function Spark({
  values,
  color = '#12B76A',
  width = 96,
  height = 26,
  className,
}: {
  values: number[];
  color?: string;
  width?: number;
  height?: number;
  className?: string;
}) {
  if (!values.length) return <span className={cn('inline-block', className)} style={{ width, height }} />;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (width - 2) / (values.length - 1) : 0;
  const d = values
    .map((v, i) => `${i ? 'L' : 'M'}${(1 + i * step).toFixed(1)} ${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`)
    .join(' ');
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className={className}>
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LevelChip({ level, title }: { level: number; title?: string }) {
  return (
    <span
      title={title}
      className="inline-flex h-6 items-center rounded-full bg-violet-50 px-2 text-xs font-bold text-violet-700 dark:bg-violet-500/20 dark:text-violet-200"
    >
      Lv {level}
    </span>
  );
}

export function StreakChip({ days, dark = false }: { days: number; dark?: boolean }) {
  if (!days) return null;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-xs font-bold',
        dark ? 'rounded-full bg-[#3A2A10] px-2 py-0.5 text-[#FBC66B]' : 'text-muted',
      )}
      title={`${days} work days in a row`}
    >
      <Flame size={12} className="text-amber-500" aria-hidden="true" />
      {days}-day streak
    </span>
  );
}

export function MoveArrow({ move }: { move: number | null }) {
  if (move == null || move === 0) return <span className="text-[11px] font-bold text-muted">—</span>;
  return (
    <span className={cn('text-[11px] font-bold', move > 0 ? 'text-emerald-600' : 'text-red-600')}>
      {move > 0 ? '▲' : '▼'}
      {Math.abs(move)}
    </span>
  );
}

export function KpiTile({
  label,
  value,
  sub,
  subTone = 'flat',
  spark,
  sparkColor,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  subTone?: 'good' | 'bad' | 'flat';
  spark?: number[];
  sparkColor?: string;
}) {
  return (
    <div className="enter hover-lift min-w-0 rounded-2xl border border-line bg-surface px-4 py-3.5">
      <div className="text-xs font-bold tracking-wide text-muted">{label}</div>
      <div className="mt-1 flex items-end justify-between gap-2">
        {/* Never cut a number: smaller type on phones, and the sparkline only where there is room. */}
        <span className="min-w-0 whitespace-nowrap text-[19px] font-extrabold tracking-tight text-ink tabular-nums sm:text-2xl"><CountUp value={value} /></span>
        {spark && spark.length > 1 && (
          <span className="hidden shrink-0 sm:block">
            <Spark values={spark} width={72} height={28} color={sparkColor} />
          </span>
        )}
      </div>
      {sub != null && (
        <div
          className={cn(
            'mt-0.5 text-xs font-bold',
            subTone === 'good' ? 'text-emerald-700 dark:text-emerald-300' : subTone === 'bad' ? 'text-red-700 dark:text-red-300' : 'text-muted',
          )}
        >
          {sub}
        </div>
      )}
    </div>
  );
}

export type Period =
  | 'today'
  | 'yesterday'
  | 'week'
  | 'last_week'
  | 'month'
  | 'last_month'
  | 'last7'
  | 'last30'
  | 'last90'
  | 'custom';

export const PERIOD_LABEL: Record<Period, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  week: 'This week',
  last_week: 'Last week',
  month: 'This month',
  last_month: 'Last month',
  last7: 'Last 7 days',
  last30: 'Last 30 days',
  last90: 'Last 90 days',
  custom: 'Custom',
};
const QUICK: Period[] = ['today', 'yesterday', 'week', 'month'];
const MORE: Period[] = ['last_week', 'last_month', 'last7', 'last30', 'last90', 'custom'];

/** Tenant-clock period picker state (every window lands on the workspace's own days). */
export function usePeriod(initial: Period = 'month') {
  const [period, setPeriod] = useState<Period>(initial);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const range = useMemo(() => {
    switch (period) {
      case 'today':
        return zonedTodayRange();
      case 'yesterday':
        return zonedYesterdayRange();
      case 'week':
        return zonedWeekRange();
      case 'last_week':
        return zonedLastWeekRange();
      case 'month':
        return zonedMonthRange(0);
      case 'last_month':
        return zonedMonthRange(-1);
      case 'last7':
        return zonedPresetRange(6);
      case 'last30':
        return zonedPresetRange(29);
      case 'last90':
        return zonedPresetRange(89);
      default: {
        const r = zonedDayRange(customFrom, customTo);
        return { from: r.from ?? zonedMonthRange(0).from, to: r.to ?? new Date().toISOString() };
      }
    }
  }, [period, customFrom, customTo]);
  return { period, setPeriod, customFrom, setCustomFrom, customTo, setCustomTo, range };
}

export function PeriodPicker({ p }: { p: ReturnType<typeof usePeriod> }) {
  const inMore = MORE.includes(p.period);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex flex-wrap rounded-xl bg-sunken p-1" role="group" aria-label="Period">
        {QUICK.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => p.setPeriod(k)}
            aria-pressed={p.period === k}
            className={cn(
              'min-h-[34px] rounded-lg px-3 text-[13px] font-semibold transition-colors',
              p.period === k ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink',
            )}
          >
            {PERIOD_LABEL[k]}
          </button>
        ))}
        <label className="sr-only" htmlFor="perf-more">More periods</label>
        <select
          id="perf-more"
          value={inMore ? p.period : ''}
          onChange={(e) => e.target.value && p.setPeriod(e.target.value as Period)}
          className={cn(
            'min-h-[34px] cursor-pointer rounded-lg border-0 bg-transparent pl-3 pr-7 text-[13px] font-semibold focus:ring-0',
            inMore ? 'bg-surface text-ink shadow-sm' : 'text-muted',
          )}
        >
          <option value="">More…</option>
          {MORE.map((k) => (
            <option key={k} value={k}>
              {PERIOD_LABEL[k]}
            </option>
          ))}
        </select>
      </div>
      <span className="text-xs font-semibold text-muted" title="Days included in this period (workspace time)">
        {rangeLabel(p.range)}
      </span>
      {p.period === 'custom' && (
        <div className="flex items-center gap-1.5 text-sm">
          <label className="sr-only" htmlFor="perf-from">From</label>
          <input id="perf-from" type="date" value={p.customFrom} onChange={(e) => p.setCustomFrom(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink" />
          <span className="text-muted">–</span>
          <label className="sr-only" htmlFor="perf-to">To</label>
          <input id="perf-to" type="date" value={p.customTo} onChange={(e) => p.setCustomTo(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink" />
        </div>
      )}
    </div>
  );
}

/** "30 Nov – 3 Dec" on the workspace clock — so "This week" vs "This month" is never a mystery. */
function rangeLabel(r: { from: string; to: string }): string {
  const f = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: getActiveTimeZone() ?? undefined });
  const a = f.format(new Date(r.from));
  const b = f.format(new Date(new Date(r.to).getTime() - 1));
  return a === b ? a : `${a} – ${b}`;
}

export const LINE_COLORS = ['#0E7C5A', '#2563EB', '#C2410C', '#7C3AED', '#0E7490'];
