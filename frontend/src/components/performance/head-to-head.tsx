'use client';

import { useMemo, useState } from 'react';
import { Panel } from '@/components/dashboard/kit';
import { fmtDuration, fmtMoneyShort, pct, type TeamRow } from '@/lib/performance';

type Metric = { label: string; get: (r: TeamRow) => number | null; fmt: (v: number | null) => string; lowerBetter?: boolean };

/** Compare any two people side by side (client-side from the team rows). */
export function HeadToHead({ rows, currency }: { rows: TeamRow[]; currency: string | null }) {
  const [a, setA] = useState<number | null>(rows[0]?.userId ?? null);
  const [b, setB] = useState<number | null>(rows[rows.length - 1]?.userId ?? null);
  const A = rows.find((r) => r.userId === a);
  const B = rows.find((r) => r.userId === b);

  const metrics: Metric[] = useMemo(
    () => [
      { label: 'Net sales', get: (r) => r.sales.net ?? null, fmt: (v) => fmtMoneyShort(v, currency) },
      { label: 'Orders created', get: (r) => r.sales.kept, fmt: (v) => String(v ?? 0) },
      { label: 'Confirmed', get: (r) => r.confirmed, fmt: (v) => String(v ?? 0) },
      { label: 'Return rate', get: (r) => r.returnRate, fmt: (v) => pct(v, 1), lowerBetter: true },
      { label: 'First reply', get: (r) => r.medianRespSec, fmt: (v) => fmtDuration(v), lowerBetter: true },
      { label: 'Points', get: (r) => r.points, fmt: (v) => String(v ?? 0) },
    ],
    [currency],
  );

  if (rows.length < 2) return null;
  const select = (value: number | null, set: (v: number) => void, label: string) => (
    <select
      aria-label={label}
      value={value ?? ''}
      onChange={(e) => set(Number(e.target.value))}
      className="h-9 rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-ink"
    >
      {rows.map((r) => (
        <option key={r.userId} value={r.userId}>
          {r.name}
        </option>
      ))}
    </select>
  );

  return (
    <Panel
      title="Head to head"
      description="Pick any two people"
      action={
        <div className="flex items-center gap-2">
          {select(a, setA, 'First person')}
          <span className="text-xs text-muted">vs</span>
          {select(b, setB, 'Second person')}
        </div>
      }
    >
      {A && B && (
        <div className="space-y-2.5">
          {metrics.map((m) => {
            const va = m.get(A);
            const vb = m.get(B);
            const max = Math.max(1e-9, Math.abs(va ?? 0), Math.abs(vb ?? 0));
            const aWins = va != null && vb != null && (m.lowerBetter ? va < vb : va > vb);
            const bWins = va != null && vb != null && (m.lowerBetter ? vb < va : vb > va);
            return (
              <div key={m.label} className="grid grid-cols-[80px_minmax(0,1fr)_120px_minmax(0,1fr)_80px] items-center gap-2 text-[13px]">
                <span className="text-right font-extrabold tabular-nums text-ink">{m.fmt(va)}</span>
                <div className="flex justify-end">
                  <div className="h-2.5 rounded-full" style={{ width: `${Math.round(((va ?? 0) / max) * 100)}%`, background: aWins ? '#12B76A' : '#9AA6B5' }} />
                </div>
                <span className="text-center font-semibold text-muted">{m.label}</span>
                <div>
                  <div className="h-2.5 rounded-full" style={{ width: `${Math.round(((vb ?? 0) / max) * 100)}%`, background: bWins ? '#12B76A' : '#9AA6B5' }} />
                </div>
                <span className="font-extrabold tabular-nums text-ink">{m.fmt(vb)}</span>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
