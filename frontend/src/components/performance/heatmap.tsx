'use client';

import { useEffect, useMemo, useState } from 'react';
import { Panel } from '@/components/dashboard/kit';
import { getHeatmap, fmtDuration } from '@/lib/performance';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 14 }, (_, i) => i + 9); // 09:00–22:00
const PAL = ['#D1F2E1', '#7FD6AB', '#F5C26B', '#E5484D'];

function tone(sec: number | null): number {
  if (sec == null) return -1;
  if (sec <= 120) return 0;
  if (sec <= 300) return 1;
  if (sec <= 600) return 2;
  return 3;
}

/** Median first reply by weekday × hour (tenant clock). Owner/admin. */
export function ReplyHeatmap({ range }: { range: { from: string; to: string } }) {
  const [cells, setCells] = useState<{ dow: number; hour: number; medianSec: number | null; n: number }[] | null>(null);

  useEffect(() => {
    let alive = true;
    getHeatmap(range)
      .then((d) => alive && setCells(d.cells))
      .catch(() => alive && setCells([]));
    return () => {
      alive = false;
    };
  }, [range]);

  // API weekday: 0 = Sunday. Rows start Monday.
  const grid = useMemo(() => {
    const m = new Map((cells ?? []).map((c) => [`${c.dow}:${c.hour}`, c]));
    return DAYS.map((label, i) => ({ label, cells: HOURS.map((h) => m.get(`${(i + 1) % 7}:${h}`) ?? null) }));
  }, [cells]);

  const insight = useMemo(() => {
    if (!cells?.length) return null;
    const avg = (xs: typeof cells) => {
      const n = xs.reduce((t, c) => t + c.n, 0);
      return n ? Math.round(xs.reduce((t, c) => t + (c.medianSec ?? 0) * c.n, 0) / n) : null;
    };
    const day = avg(cells.filter((c) => c.hour >= 10 && c.hour < 18));
    const eve = avg(cells.filter((c) => c.hour >= 18));
    if (day && eve && eve >= day * 2) return `Evenings after 18:00 take ${fmtDuration(eve)} vs ${fmtDuration(day)} in the day.`;
    return null;
  }, [cells]);

  return (
    <Panel title="First reply speed by hour" description="Typical wait before a teammate replies · darker = slower">
      {cells == null ? (
        <div className="h-[200px] animate-pulse rounded-xl bg-sunken" />
      ) : cells.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No replies in this period.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-separate" style={{ borderSpacing: 3 }}>
              <thead>
                <tr>
                  <th className="w-9" />
                  {HOURS.map((h) => (
                    <th key={h} className="text-center text-[11px] font-semibold text-muted">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.map((row) => (
                  <tr key={row.label}>
                    <th scope="row" className="pr-1 text-left text-[11px] font-bold text-muted">
                      {row.label}
                    </th>
                    {row.cells.map((c, i) => {
                      const t = tone(c?.medianSec ?? null);
                      return (
                        <td
                          key={i}
                          title={c ? `${row.label} ${HOURS[i]}:00 · ${fmtDuration(c.medianSec)} · ${c.n} replies` : `${row.label} ${HOURS[i]}:00 · no replies`}
                          className="h-6 min-w-[18px] rounded"
                          style={{ background: t < 0 ? 'rgb(var(--sunken))' : PAL[t] }}
                        />
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-muted">
            Under 2 min
            {PAL.map((c) => (
              <span key={c} className="h-2.5 w-5 rounded" style={{ background: c }} />
            ))}
            Over 10 min
          </div>
          {insight && (
            <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
              {insight}
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
