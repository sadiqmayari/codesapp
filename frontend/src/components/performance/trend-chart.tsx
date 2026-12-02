'use client';

import { useEffect, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Panel } from '@/components/dashboard/kit';
import { fmtMoney, fmtMoneyShort, getTrend, type Board, type TrendView } from '@/lib/performance';
import { cn } from '@/lib/utils';
import { LINE_COLORS } from './kit';

/**
 * Daily trend: top people vs the team average. Agents get only themselves
 * against the average (the API enforces that for money metrics).
 */
export function TrendChart({
  range,
  board,
  title,
  description,
  metrics,
  currency,
  onlyUserId,
}: {
  range: { from: string; to: string };
  board: Board;
  title: string;
  description: string;
  metrics: { key: string; label: string }[];
  currency?: string | null;
  /** Show just this person against the team average. */
  onlyUserId?: number;
}) {
  const [metric, setMetric] = useState(metrics[0].key);
  const [data, setData] = useState<TrendView | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    let alive = true;
    setErr(false);
    getTrend(range, metric, board)
      .then((d) => alive && setData(onlyUserId ? { ...d, lines: d.lines.filter((l) => l.userId === onlyUserId) } : d))
      .catch(() => alive && setErr(true));
    return () => {
      alive = false;
    };
  }, [range, metric, board, onlyUserId]);

  const rows =
    data?.days.map((d, i) => {
      const row: Record<string, number | string> = { day: d.slice(5).replace('-', '/'), avg: data.avg[i] };
      data.lines.forEach((l) => (row[`u${l.userId}`] = l.values[i]));
      return row;
    }) ?? [];
  const isMoney = metric === 'net';
  const fmt = (v: number) => (isMoney ? fmtMoney(v, currency) : String(Math.round(v * 10) / 10));
  // Axis labels only may be short (Rs 40K); tooltips show the full figure.
  const axisFmt = (v: number) => (isMoney ? fmtMoneyShort(v, currency) : String(Math.round(v * 10) / 10));

  return (
    <Panel
      className="flex flex-col"
      title={title}
      description={description}
      action={
        metrics.length > 1 ? (
          <div className="inline-flex rounded-xl bg-sunken p-1" role="group" aria-label="Metric">
            {metrics.map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={metric === m.key}
                onClick={() => setMetric(m.key)}
                className={cn(
                  'min-h-[32px] rounded-lg px-3 text-[13px] font-semibold',
                  metric === m.key ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink',
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        ) : null
      }
    >
      {err ? (
        <p className="py-10 text-center text-sm text-muted">Couldn&apos;t load the trend.</p>
      ) : !data ? (
        <div className="h-[240px] animate-pulse rounded-xl bg-sunken" />
      ) : data.lines.length === 0 && !onlyUserId ? (
        <p className="py-10 text-center text-sm text-muted">No activity in this period yet.</p>
      ) : (
        <>
          {/* Grows to the row height when a taller card sits beside it. */}
          <div className="min-h-[240px] flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgb(var(--line))" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} width={56} tickFormatter={axisFmt} />
                <Tooltip
                  formatter={(v: number, name: string) => [
                    fmt(v),
                    name === 'avg' ? 'Team average' : data.lines.find((l) => `u${l.userId}` === name)?.name ?? name,
                  ]}
                  contentStyle={{ borderRadius: 12, border: '1px solid rgb(var(--line))', fontSize: 12 }}
                />
                <Line type="monotone" dataKey="avg" stroke="#9AA6B5" strokeDasharray="5 5" strokeWidth={2} dot={false} />
                {data.lines.map((l, i) => (
                  <Line key={l.userId} type="monotone" dataKey={`u${l.userId}`} stroke={LINE_COLORS[i % LINE_COLORS.length]} strokeWidth={2.5} dot={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-[13px]">
            {data.lines.map((l, i) => (
              <span key={l.userId} className="inline-flex items-center gap-1.5 text-ink">
                <span className="h-[3px] w-3 rounded" style={{ background: LINE_COLORS[i % LINE_COLORS.length] }} />
                {l.name}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 text-muted">
              <span className="w-3 border-t-2 border-dashed border-[#9AA6B5]" />
              Team average
            </span>
          </div>
        </>
      )}
    </Panel>
  );
}
