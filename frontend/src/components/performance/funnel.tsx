'use client';

import { Panel } from '@/components/dashboard/kit';
import { cn } from '@/lib/utils';
import type { SalesStats } from '@/lib/performance';

/**
 * Order funnel on ONE base so every card agrees:
 * Created → Shipped (% of created) → Delivered / Returned / On the way
 * (% of SHIPPED — the same base as the return rate everywhere).
 */
export function OrderFunnel({ s, description }: { s: SalesStats; description?: string }) {
  const placed = s.placed || 0;
  const shipped = s.shipped ?? 0;
  const onTheWay = Math.max(0, shipped - s.delivered - s.returned);
  const cancelled = s.cancelled ?? 0;
  const notShipped = Math.max(0, placed - shipped - cancelled);
  const ofShipped = (n: number) => (shipped ? Math.round((n / shipped) * 100) : 0);

  const main = [
    { label: 'Created', n: placed, pct: placed ? 100 : 0, note: '', color: 'bg-navy' },
    { label: 'Shipped', n: shipped, pct: placed ? Math.round((shipped / placed) * 100) : 0, note: 'of created', color: 'bg-cyan-600' },
    { label: 'Delivered', n: s.delivered, pct: ofShipped(s.delivered), note: 'of shipped', color: 'bg-emerald-500' },
    { label: 'Returned', n: s.returned, pct: ofShipped(s.returned), note: 'of shipped', color: 'bg-red-500' },
    { label: 'Still on the way', n: onTheWay, pct: ofShipped(onTheWay), note: 'of shipped', color: 'bg-amber-400' },
  ];

  return (
    <Panel title="Order funnel" description={description ?? `${placed} orders created in this period`}>
      {placed === 0 ? (
        <p className="text-sm text-muted">No orders in this period.</p>
      ) : (
        <>
          <div className="space-y-3">
            {main.map((x, i) => (
              <div key={x.label} className={cn(i >= 2 && 'pl-3')}>
                <div className="flex justify-between gap-2 text-[13px]">
                  <span className="font-semibold text-ink">{x.label}</span>
                  <span className="font-extrabold tabular-nums text-ink">
                    {x.n.toLocaleString()}{' '}
                    {i > 0 && (
                      <span className="font-semibold text-muted">
                        {x.pct}% {x.note}
                      </span>
                    )}
                  </span>
                </div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-sunken">
                  <div className={cn('h-full rounded-full', x.color)} style={{ width: `${x.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
          {(cancelled > 0 || notShipped > 0) && (
            <div className="mt-4 space-y-1 border-t border-line pt-3 text-[13px] text-muted">
              {notShipped > 0 && (
                <div className="flex justify-between">
                  <span>Not shipped yet</span>
                  <span className="font-bold tabular-nums">{notShipped.toLocaleString()}</span>
                </div>
              )}
              {cancelled > 0 && (
                <div className="flex justify-between">
                  <span>Cancelled before shipping</span>
                  <span className="font-bold tabular-nums">{cancelled.toLocaleString()}</span>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
