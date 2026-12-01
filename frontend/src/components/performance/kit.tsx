'use client';

import { useMemo, useState } from 'react';
import { Flame } from 'lucide-react';
import { cn, zonedDayRange, zonedMonthRange, zonedTodayRange, zonedWeekRange } from '@/lib/utils';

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
    <div className="min-w-0 rounded-2xl border border-line bg-surface px-4 py-3.5">
      <div className="text-xs font-bold tracking-wide text-muted">{label}</div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <span className="truncate text-2xl font-extrabold tracking-tight text-ink tabular-nums">{value}</span>
        {spark && spark.length > 1 && <Spark values={spark} width={72} height={28} color={sparkColor} />}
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

export type Period = 'today' | 'week' | 'month' | 'custom';

/** Tenant-clock period picker state (same windows as the old leaderboard). */
export function usePeriod(initial: Period = 'month') {
  const [period, setPeriod] = useState<Period>(initial);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const range = useMemo(() => {
    if (period === 'today') return zonedTodayRange();
    if (period === 'week') return zonedWeekRange();
    if (period === 'month') return zonedMonthRange(0);
    const r = zonedDayRange(customFrom, customTo);
    return { from: r.from ?? zonedMonthRange(0).from, to: r.to ?? new Date().toISOString() };
  }, [period, customFrom, customTo]);
  return { period, setPeriod, customFrom, setCustomFrom, customTo, setCustomTo, range };
}

export function PeriodPicker({ p }: { p: ReturnType<typeof usePeriod> }) {
  const opts: [Period, string][] = [
    ['today', 'Today'],
    ['week', 'Week'],
    ['month', 'Month'],
    ['custom', 'Custom'],
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-xl bg-sunken p-1" role="group" aria-label="Period">
        {opts.map(([k, label]) => (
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
            {label}
          </button>
        ))}
      </div>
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

export const LINE_COLORS = ['#0E7C5A', '#2563EB', '#C2410C', '#7C3AED', '#0E7490'];
