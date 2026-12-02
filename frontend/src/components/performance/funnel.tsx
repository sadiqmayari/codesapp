'use client';

import { Panel } from '@/components/dashboard/kit';
import { cn } from '@/lib/utils';
import { fmtMoney, type FunnelSteps, type SalesStats } from '@/lib/performance';

/** Funnel steps from one person's stats (amounts only when visible). */
export function funnelFromSales(s: SalesStats): FunnelSteps {
  const v = (x: number | undefined) => (s.net == null ? null : Math.round(x ?? 0));
  return {
    created: { n: s.placed, value: v((s.net ?? 0) + (s.returnedValue ?? 0) + (s.cancelledValue ?? 0)) },
    shipped: { n: s.shipped ?? 0, value: v(s.shippedValue) },
    delivered: { n: s.delivered, value: v(s.deliveredValue) },
    inTransit: { n: s.inTransit ?? 0, value: v(s.inTransitValue) },
    failedOut: { n: s.failedOut ?? 0, value: v(s.failedOutValue) },
    returnedBack: { n: s.returnedBack ?? 0, value: v(s.returnedBackValue) },
    cancelled: { n: s.cancelled ?? 0, value: v(s.cancelledValue) },
    notShipped: { n: s.notShipped ?? 0, value: v(s.notShippedValue) },
    net: { n: s.kept, value: s.net ?? null },
  };
}

const COLOR = {
  shipped: 'bg-cyan-600',
  delivered: 'bg-emerald-500',
  inTransit: 'bg-blue-500',
  failedOut: 'bg-amber-500',
  returnedBack: 'bg-red-500',
  cancelled: 'bg-gray-400',
  notShipped: 'bg-gray-300 dark:bg-gray-600',
};

/**
 * Where every order created in the period is now — count + amount (after
 * discount, no shipping/tax) per step. Delivered / in transit / failed /
 * returned are shares of SHIPPED, the same base as the return rate.
 */
export function OrderFunnel({
  f,
  currency,
  title = 'Where the orders are now',
  description,
}: {
  f: FunnelSteps;
  currency?: string | null;
  title?: string;
  description?: string;
}) {
  const created = f.created.n;
  const shipped = f.shipped.n;
  const money = f.created.value != null;
  const ofShipped = (n: number) => (shipped ? `${((n / shipped) * 100).toFixed(1)}% of shipped` : '');
  const back = f.failedOut.n + f.returnedBack.n;

  const Row = ({
    label,
    n,
    value,
    share,
    pct,
    color,
    indent,
    strong,
  }: {
    label: string;
    n: number;
    value: number | null;
    share?: string;
    pct: number;
    color?: string;
    indent?: boolean;
    strong?: boolean;
  }) => (
    <div className={cn('py-2', indent && 'pl-4')}>
      {/* Fixed columns (label · count · amount) so every row lines up; the
          share sits under the label instead of squeezing the columns. */}
      <div className="grid grid-cols-[minmax(0,1fr)_3.5rem_auto] items-baseline gap-x-3 text-[13px]">
        <span className="min-w-0">
          <span className={cn('block truncate text-ink', strong ? 'font-bold' : 'font-semibold')} title={label}>{label}</span>
          {share && <span className="block text-xs text-muted">{share}</span>}
        </span>
        <span className="text-right font-extrabold tabular-nums text-ink">{n.toLocaleString()}</span>
        {money ? <span className="min-w-[6.5rem] text-right tabular-nums text-muted">{fmtMoney(value, currency)}</span> : <span />}
      </div>
      {color && (
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-sunken">
          <div className={cn('h-full rounded-full', color)} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
        </div>
      )}
    </div>
  );

  return (
    <Panel
      title={title}
      description={description ?? `${created.toLocaleString()} orders created in this period${money ? ' · amounts after discount' : ''}`}
    >
      {created === 0 ? (
        <p className="text-sm text-muted">No orders in this period.</p>
      ) : (
        <div className="divide-y divide-line/70">
          <Row label="Orders created" n={created} value={f.created.value} pct={100} strong />
          <Row label="Shipped" n={shipped} value={f.shipped.value} share={`${((shipped / created) * 100).toFixed(1)}% of created`} pct={(shipped / created) * 100} color={COLOR.shipped} />
          <Row indent label="Delivered" n={f.delivered.n} value={f.delivered.value} share={ofShipped(f.delivered.n)} pct={shipped ? (f.delivered.n / shipped) * 100 : 0} color={COLOR.delivered} />
          <Row indent label="In transit" n={f.inTransit.n} value={f.inTransit.value} share={ofShipped(f.inTransit.n)} pct={shipped ? (f.inTransit.n / shipped) * 100 : 0} color={COLOR.inTransit} />
          <Row indent label="Failed, not back yet" n={f.failedOut.n} value={f.failedOut.value} share={ofShipped(f.failedOut.n)} pct={shipped ? (f.failedOut.n / shipped) * 100 : 0} color={COLOR.failedOut} />
          <Row indent label="Physically returned" n={f.returnedBack.n} value={f.returnedBack.value} share={ofShipped(f.returnedBack.n)} pct={shipped ? (f.returnedBack.n / shipped) * 100 : 0} color={COLOR.returnedBack} />
          <Row label="Cancelled before shipping" n={f.cancelled.n} value={f.cancelled.value} share={`${((f.cancelled.n / created) * 100).toFixed(1)}% of created`} pct={(f.cancelled.n / created) * 100} color={COLOR.cancelled} />
          <Row label="Not shipped yet" n={f.notShipped.n} value={f.notShipped.value} pct={(f.notShipped.n / created) * 100} color={COLOR.notShipped} />
          <div className="flex flex-wrap items-baseline justify-between gap-2 pt-3 text-[13px]">
            <span className="text-muted">
              Return rate <b className="text-ink">{shipped ? `${((back / shipped) * 100).toFixed(1)}%` : '—'}</b> ({back} of {shipped} shipped)
            </span>
            <span className="text-muted">
              Net sales <b className="text-ink">{money ? fmtMoney(f.net.value, currency) : `${f.net.n} orders`}</b>
              {money && <> · {f.net.n} orders kept</>}
            </span>
          </div>
        </div>
      )}
    </Panel>
  );
}
