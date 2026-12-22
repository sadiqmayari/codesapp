'use client';

import Link from 'next/link';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { Card, CardHeader } from '@/components/ui/card';
import { formatMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import { monthLabel, PLATFORM_LABEL, type CostsToCheck, type PnlLine, type PnlMonth, type PnlReport } from '@/lib/pnl';

const COST_KINDS = new Set(['cost', 'deduction']);

/** Lines whose drill-down sheet exists. */
export const DRILLABLE = new Set(['unfulfilled_gross', 'returns', 'cogs', 'ad_spend', 'ad_tax', 'delivery', 'payment_fees', 'payroll', 'expenses']);

function pctText(v: number | null) {
  return v == null ? '—' : `${v}%`;
}

export function changeText(l: PnlLine) {
  if (l.previous == null) return '';
  if (l.key === 'net_profit' && l.previous > 0 && l.amount < 0) return 'to a loss';
  if (l.key === 'net_profit' && l.previous < 0 && l.amount > 0) return 'to a profit';
  if (l.change == null) return '—';
  return `${l.change > 0 ? '+' : ''}${l.change}%`;
}

/** Is a change good for the business? Costs going up is bad. */
function changeTone(l: PnlLine): string {
  if (l.change == null || l.change === 0) return 'text-muted';
  const costLike = COST_KINDS.has(l.kind);
  const good = costLike ? l.change < 0 : l.change > 0;
  return good ? 'text-brand-700' : 'text-red-700';
}

export function lineSub(l: PnlLine, r: PnlReport): string | null {
  const c = r.counts;
  switch (l.key) {
    case 'shipped_gross':
      return `${c.shippedOrders.toLocaleString()} orders handed to couriers, before discounts`;
    case 'unfulfilled_gross':
      return `${(c.unfulfilledOrders ?? 0).toLocaleString()} placed this period, not booked with a courier yet`;
    case 'sales_total':
      return 'Shipped + unfulfilled, before discounts';
    case 'discounts':
      return l.parts ? Object.entries(l.parts).map(([k, v]) => `${k} ${formatMoney(v, r.currency)}`).join(' · ') : null;
    case 'returns':
      return `${c.returnsParcels.toLocaleString()} parcels physically back this period`;
    case 'net_sales':
      return r.mode === 'with_unfulfilled'
        ? 'Includes unfulfilled orders · cancelled-before-shipping not counted'
        : 'Unfulfilled and cancelled-before-shipping orders are not counted';
    case 'cogs':
      if (r.mode === 'with_unfulfilled')
        return `Cost of shipped + unfulfilled items (today's cost), less returned stock${r.coverage.unitsNoCost ? ` · ${r.coverage.unitsNoCost.toLocaleString()} units have no cost` : ''}`;
      return r.coverage.unitsNoCost
        ? `Cost of shipped items, less returned stock · ${r.coverage.unitsNoCost.toLocaleString()} units have no cost`
        : 'Cost of shipped items, less returned stock';
    case 'ad_spend':
      return l.parts ? Object.entries(l.parts).map(([p, v]) => `${PLATFORM_LABEL[p] ?? p} ${formatMoney(v, r.currency)}`).join(' · ') : null;
    case 'ad_tax': {
      const t = r.settings.adTax;
      if (!t.enabled) return 'Switched off in Expenses → Tax on ad spend';
      const rates = Object.keys(l.parts ?? {}).map((p) => `${PLATFORM_LABEL[p] ?? p} ${t.rates[p as keyof typeof t.rates]}%`);
      return rates.length ? `${rates.join(' · ')} · change in Expenses` : 'Change the % in Expenses';
    }
    case 'delivery':
      return `${c.deliveryStatements.toLocaleString()} courier statements received this period`;
    case 'payment_fees':
      return c.payfastPayouts ? `PayFast fees + tax on ${c.payfastPayouts} payouts` : 'PayFast fees + tax';
    case 'contribution':
      return 'What the orders earned after their own costs';
    case 'payroll':
      if (!r.coverage.payrollMonthly) return 'Pick a whole month to include payroll';
      return `${c.payrollPeople} people · ${r.coverage.payrollApproved ? 'approved run' : 'run not approved yet (draft)'}`;
    case 'expenses':
      return l.parts && Object.keys(l.parts).length
        ? Object.entries(l.parts).map(([k, v]) => {
            const po = r.perOrder?.find((x) => x.category === k);
            return po
              ? `${k} ${formatMoney(v, r.currency)} (${formatMoney(po.rate, r.currency)} × ${po.parcels.toLocaleString()} parcels)`
              : `${k} ${formatMoney(v, r.currency)}`;
          }).join(' · ')
        : 'Nothing recorded yet';
    default:
      return null;
  }
}

export function KpiTiles({ r }: { r: PnlReport }) {
  const s = r.statement;
  const line = (k: string) => s.lines.find((l) => l.key === k);
  const ns = line('net_sales');
  const loss = s.netProfit < 0;
  const ads = (line('ad_spend')?.amount ?? 0) + (line('ad_tax')?.amount ?? 0);
  const adsShare = s.totalCosts > 0 ? Math.round((ads / s.totalCosts) * 100) : 0;
  const tile = (label: string, value: string, sub: string, tone?: 'good' | 'bad', dark?: boolean) => (
    <div className={cn('flex flex-col gap-1.5 rounded-xl p-4', dark ? 'bg-navy text-white' : 'border border-line bg-surface')}>
      <span className={cn('text-xs font-semibold', dark ? 'text-white/70' : 'text-muted')}>{label}</span>
      <span className="text-2xl font-extrabold tabular-nums tracking-tight">{value}</span>
      <span
        className={cn(
          'text-xs font-semibold',
          dark ? (tone === 'bad' ? 'text-orange-300' : 'text-emerald-300') : tone === 'bad' ? 'text-red-700' : tone === 'good' ? 'text-brand-700' : 'text-muted',
        )}
      >
        {sub}
      </span>
    </div>
  );
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {tile(
        'Net sales',
        formatMoney(s.netSales, r.currency),
        ns?.change != null && r.previous ? `${ns.change > 0 ? '▲' : '▼'} ${Math.abs(ns.change)}% vs ${monthLabel(r.previous.label.slice(0, 7))}` : r.mode === 'with_unfulfilled' ? 'Shipped + unfulfilled − returned' : 'Shipped − returned',
        ns?.change != null ? (ns.change >= 0 ? 'good' : 'bad') : undefined,
      )}
      {tile('Gross profit', formatMoney(s.grossProfit, r.currency), `${pctText(s.margins.gross)} margin · after product cost`, 'good')}
      {tile('Total costs', formatMoney(s.totalCosts, r.currency), ads ? `Ads + ad tax = ${adsShare}% of costs` : 'Excluding product cost')}
      {tile(
        loss ? 'Net loss' : 'Net profit',
        formatMoney(s.netProfit, r.currency),
        r.previous
          ? `${pctText(s.margins.net)} margin · ${monthLabel(r.previous.label.slice(0, 7))} ${r.previous.netProfit < 0 ? 'lost' : 'made'} ${formatMoney(Math.abs(r.previous.netProfit), r.currency)}`
          : `${pctText(s.margins.net)} margin`,
        loss ? 'bad' : 'good',
        true,
      )}
    </div>
  );
}

export function CoverageCallout({ r, expensesHref }: { r: PnlReport; expensesHref: string }) {
  const c = r.coverage;
  const items: React.ReactNode[] = [];
  if (c.payrollMonthly && !c.payrollApproved && r.counts.payrollPeople > 0)
    items.push(<span key="p">no payroll run approved yet (showing this month&apos;s draft)</span>);
  if (c.noExpenses)
    items.push(
      <span key="e">
        no rent, packaging or other expenses recorded — <Link href={expensesHref} className="font-semibold underline">add expenses</Link>
      </span>,
    );
  if (c.costsToCheck.high + c.costsToCheck.missing > 0)
    items.push(
      <span key="c">
        {c.costsToCheck.high} products cost more than 30% of their price{c.costsToCheck.missing ? `, ${c.costsToCheck.missing} have no cost` : ''} —{' '}
        <a href="#costs" className="font-semibold underline">check product costs</a>
      </span>,
    );
  const ns = c.notShipped;
  const withU = r.mode === 'with_unfulfilled';
  const info = withU
    ? ns.cancelledBeforeShipping.orders > 0
      ? `Not counted in net sales: ${ns.cancelledBeforeShipping.orders.toLocaleString()} cancelled before shipping (${formatMoney(ns.cancelledBeforeShipping.value, r.currency)}).`
      : null
    : ns.unfulfilled.orders + ns.cancelledBeforeShipping.orders > 0
      ? `Not counted in net sales: ${ns.unfulfilled.orders.toLocaleString()} unfulfilled orders (${formatMoney(ns.unfulfilled.value, r.currency)}) and ${ns.cancelledBeforeShipping.orders.toLocaleString()} cancelled before shipping (${formatMoney(ns.cancelledBeforeShipping.value, r.currency)}).`
      : null;
  if (!items.length && !info) return null;
  return (
    <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>
        {items.length > 0 && (
          <>
            <strong>
              {items.length} thing{items.length > 1 ? 's' : ''} to finish before this is complete:
            </strong>{' '}
            {items.map((it, i) => (
              <span key={i}>
                {i > 0 && ' · '}
                {it}
              </span>
            ))}
            .{' '}
          </>
        )}
        {info}
      </div>
    </div>
  );
}

/** Shown only in the "Shipped + unfulfilled" view. */
export function ProjectionNote({ r }: { r: PnlReport }) {
  if (r.mode !== 'with_unfulfilled') return null;
  const u = r.statement.lines.find((l) => l.key === 'unfulfilled_gross');
  return (
    <div className="flex gap-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">
      <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>
        <strong>Projection.</strong> Includes {(r.counts.unfulfilledOrders ?? 0).toLocaleString()} unfulfilled orders
        {u ? ` (${formatMoney(u.amount, r.currency)} before discounts)` : ''} as if they ship. Some may still be cancelled or
        returned, and their delivery charges aren&apos;t in yet. Don&apos;t add months together in this view — an order counted here
        is counted again in the month it ships.
      </div>
    </div>
  );
}

export function Statement({ r, onLine }: { r: PnlReport; onLine: (key: string, label: string) => void }) {
  const prevLabel = r.previous ? monthLabel(r.previous.label.slice(0, 7)).split(' ')[0] : null;
  return (
    <Card className="min-w-0 overflow-hidden">
      <CardHeader
        title={`Statement · ${r.period.month ? monthLabel(r.period.month) : r.period.label}`}
        description={`${r.counts.shippedOrders.toLocaleString()} orders shipped${r.mode === 'with_unfulfilled' ? ` · ${(r.counts.unfulfilledOrders ?? 0).toLocaleString()} unfulfilled` : ''} · ${r.counts.returnsParcels.toLocaleString()} returns received`}
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse text-sm" data-keep-table="slim">
          <thead>
            <tr className="bg-sunken text-right text-xs text-muted">
              <th scope="col" className="px-5 py-2.5 text-left font-semibold">Line</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">{r.period.month ? monthLabel(r.period.month).split(' ')[0] : 'Period'}</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">% of net sales</th>
              {prevLabel && <th scope="col" className="px-3 py-2.5 font-semibold">{prevLabel}</th>}
              {prevLabel && <th scope="col" className="px-5 py-2.5 font-semibold">Change</th>}
            </tr>
          </thead>
          <tbody>
            {r.statement.lines.map((l) => {
              const sub = lineSub(l, r);
              const total = l.kind === 'subtotal' || l.kind === 'total';
              const final = l.kind === 'total';
              const loss = final && l.amount < 0;
              const child = l.kind === 'deduction';
              const drill = DRILLABLE.has(l.key);
              const projected = l.key === 'unfulfilled_gross';
              const label = `${COST_KINDS.has(l.kind) ? '− ' : projected ? '+ ' : ''}${final && loss ? 'Net profit (loss)' : l.label}`;
              return (
                <tr
                  key={l.key}
                  className={cn(
                    'border-t border-line',
                    final ? (loss ? 'bg-red-50' : 'bg-brand-50') : total ? 'bg-sunken/60' : projected ? 'bg-violet-50' : '',
                    drill && 'cursor-pointer hover:bg-sunken',
                  )}
                  onClick={drill ? () => onLine(l.key, l.label) : undefined}
                >
                  <td className={cn('px-5 py-2.5', (child || projected) && 'pl-9 text-[13px]', projected && 'text-violet-800', total ? 'font-extrabold' : 'font-semibold')}>
                    {drill ? (
                      <button type="button" className="text-left hover:underline" onClick={(e) => { e.stopPropagation(); onLine(l.key, l.label); }}>
                        {label}
                      </button>
                    ) : (
                      label
                    )}
                    {sub && <div className="text-xs font-medium text-muted">{sub}</div>}
                  </td>
                  <td
                    className={cn(
                      'px-3 py-2.5 text-right tabular-nums',
                      total && 'font-extrabold',
                      loss ? 'text-red-700' : final ? 'text-brand-700' : projected ? 'text-violet-700' : COST_KINDS.has(l.kind) ? 'text-orange-800' : '',
                    )}
                  >
                    {formatMoney(l.amount, r.currency)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-muted">{pctText(l.pct)}</td>
                  {prevLabel && <td className="px-3 py-2.5 text-right tabular-nums text-muted">{formatMoney(l.previous ?? 0, r.currency)}</td>}
                  {prevLabel && <td className={cn('px-5 py-2.5 text-right font-semibold tabular-nums', changeTone(l))}>{changeText(l)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** "Shipped sales → profit" horizontal waterfall (CSS bars, no chart lib). */
export function Waterfall({ r }: { r: PnlReport }) {
  const L = Object.fromEntries(r.statement.lines.map((l) => [l.key, l.amount]));
  const withU = r.mode === 'with_unfulfilled';
  const top = Math.max(1, (L.shipped_gross ?? 0) + (withU ? L.unfulfilled_gross ?? 0 : 0));
  const pct = (v: number) => (v / top) * 100;
  const short = (v: number) => {
    const a = Math.abs(v);
    const s = a >= 1e6 ? `${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M` : a >= 1e3 ? `${Math.round(a / 1e3)}K` : `${Math.round(a)}`;
    return `${v < 0 ? '−' : ''}${s}`;
  };
  type Row = { label: string; left: number; width: number; amount: string; tone: 'keep' | 'cost' | 'lost' | 'loss' | 'projected' };
  const rows: Row[] = [];
  let level = top;
  const step = (label: string, v: number, tone: 'cost' | 'lost') => {
    if (!v) return;
    const next = level - v;
    rows.push({ label, left: pct(Math.max(0, next)), width: pct(Math.min(v, Math.max(0, level))), amount: short(-v), tone });
    level = next;
  };
  const keep = (label: string, v: number) => {
    rows.push(v >= 0 ? { label, left: 0, width: pct(v), amount: short(v), tone: 'keep' } : { label, left: 0, width: pct(-v), amount: short(v), tone: 'loss' });
    level = v;
  };
  if (withU) {
    const shipped = L.shipped_gross ?? 0;
    const unf = L.unfulfilled_gross ?? 0;
    rows.push({ label: 'Shipped sales', left: 0, width: pct(shipped), amount: short(shipped), tone: 'keep' });
    rows.push({ label: 'Unfulfilled', left: pct(shipped), width: pct(unf), amount: `+${short(unf)}`, tone: 'projected' });
    keep('Sales incl. unf.', top);
  } else keep('Shipped sales', top);
  step('Discounts', L.discounts ?? 0, 'lost');
  step('Returns', L.returns ?? 0, 'lost');
  keep('Net sales', L.net_sales ?? 0);
  step('Product cost', L.cogs ?? 0, 'cost');
  keep('Gross profit', L.gross_profit ?? 0);
  step('Ad spend', L.ad_spend ?? 0, 'cost');
  step('Tax on ads', L.ad_tax ?? 0, 'cost');
  step('Delivery', L.delivery ?? 0, 'cost');
  step('Payment fees', L.payment_fees ?? 0, 'cost');
  step('Payroll', L.payroll ?? 0, 'cost');
  step('Expenses', L.expenses ?? 0, 'cost');
  keep(r.statement.netProfit < 0 ? 'Net loss' : 'Net profit', r.statement.netProfit);
  const color = { keep: 'bg-brand-600', cost: 'bg-orange-400', lost: 'bg-gray-400', loss: 'bg-red-600', projected: 'bg-violet-500' };
  return (
    <Card className="min-w-0">
      <CardHeader title={withU ? 'From all sales to profit' : 'From shipped sales to profit'} />
      <div className="flex flex-col gap-2 px-5 pb-5">
        {rows.map((row) => (
          <div key={row.label} className="grid grid-cols-[110px_minmax(0,1fr)_72px] items-center gap-2 text-xs">
            <span className={cn('text-ink/80', (row.tone === 'keep' || row.tone === 'loss') && 'font-bold text-ink')}>{row.label}</span>
            <div className="relative h-4 rounded bg-sunken">
              <div className={cn('absolute inset-y-0 rounded', color[row.tone])} style={{ left: `${row.left}%`, width: `${Math.max(row.width, 0.6)}%` }} />
            </div>
            <span className={cn('text-right font-semibold tabular-nums', row.tone === 'cost' && 'text-orange-800', row.tone === 'loss' && 'text-red-700', row.tone === 'projected' && 'text-violet-700')}>{row.amount}</span>
          </div>
        ))}
        <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-brand-600" />What&apos;s left</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-orange-400" />Costs</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-gray-400" />Sales lost</span>
          {withU && <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-violet-500" />Not shipped yet</span>}
        </div>
      </div>
    </Card>
  );
}

export function CostsToCheckCard({ data, currency }: { data: CostsToCheck | null; currency: string }) {
  if (!data || data.high + data.missing === 0) return null;
  return (
    <Card id="costs" className="min-w-0 overflow-hidden">
      <CardHeader
        title="Product costs to check"
        description={`${data.high} of ${data.total} products cost more than 30% of their price${data.missing ? ` and ${data.missing} have no cost` : ''}. A wrong cost changes your profit.`}
        action={<Link href="/inventory" className="text-sm font-semibold text-brand-700 hover:underline">Open Inventory →</Link>}
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="bg-sunken text-right text-xs text-muted">
              <th scope="col" className="px-5 py-2.5 text-left">Product</th>
              <th scope="col" className="px-3 py-2.5">Price</th>
              <th scope="col" className="px-3 py-2.5">Cost</th>
              <th scope="col" className="px-5 py-2.5">Cost % of price</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((p) => (
              <tr key={p.variantId} className="border-t border-line text-right">
                <th scope="row" className="px-5 py-2.5 text-left font-semibold">
                  <Link href={`/inventory?q=${encodeURIComponent(p.name.split(' · ')[0])}`} className="hover:underline">{p.name}</Link>
                </th>
                <td className="px-3 py-2.5 tabular-nums">{formatMoney(p.price, currency)}</td>
                <td className="px-3 py-2.5 tabular-nums">{formatMoney(p.cost, currency)}</td>
                <td className="px-5 py-2.5 font-extrabold tabular-nums text-orange-800">{p.pct != null ? `${p.pct}%` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function MonthsTable({ months, currency }: { months: PnlMonth[] | null; currency: string }) {
  if (!months) return null;
  const maxMargin = Math.max(1, ...months.map((m) => Math.abs(m.margin ?? 0)));
  return (
    <Card className="min-w-0 overflow-hidden">
      <CardHeader title="Month by month" description="Delivery = courier statements received that month · tax at your ad-tax %" />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="bg-sunken text-right text-xs text-muted">
              <th scope="col" className="px-5 py-2.5 text-left">Month</th>
              <th scope="col" className="px-3 py-2.5">Net sales</th>
              <th scope="col" className="px-3 py-2.5">Gross profit</th>
              <th scope="col" className="px-3 py-2.5">Ad spend</th>
              <th scope="col" className="px-3 py-2.5">Tax on ads</th>
              <th scope="col" className="px-3 py-2.5">Delivery</th>
              <th scope="col" className="px-3 py-2.5">Payroll</th>
              <th scope="col" className="px-3 py-2.5">Expenses</th>
              <th scope="col" className="px-3 py-2.5">Net profit</th>
              <th scope="col" className="px-5 py-2.5">Margin</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} className={cn('border-t border-line text-right', m.current && 'bg-sunken/60')}>
                <th scope="row" className="px-5 py-2.5 text-left font-bold">
                  {monthLabel(m.month)}
                  {m.current && <div className="text-xs font-medium text-muted">This month</div>}
                </th>
                <td className="px-3 py-2.5 tabular-nums">{formatMoney(m.netSales, currency)}</td>
                <td className="px-3 py-2.5 tabular-nums">{formatMoney(m.grossProfit, currency)}</td>
                <td className="px-3 py-2.5 tabular-nums text-orange-800">{formatMoney(m.adSpend, currency)}</td>
                <td className="px-3 py-2.5 tabular-nums text-orange-800">{formatMoney(m.adTax, currency)}</td>
                <td className="px-3 py-2.5 tabular-nums text-orange-800">{formatMoney(m.delivery, currency)}</td>
                <td className="px-3 py-2.5 tabular-nums text-orange-800">{formatMoney(m.payroll, currency)}</td>
                <td className="px-3 py-2.5 tabular-nums text-orange-800">{formatMoney(m.expenses, currency)}</td>
                <td className={cn('px-3 py-2.5 font-extrabold tabular-nums', m.netProfit < 0 ? 'text-red-700' : 'text-brand-700')}>
                  {formatMoney(m.netProfit, currency)}
                </td>
                <td className="px-5 py-2.5">
                  <div className="flex items-center justify-end gap-2">
                    <div className="h-1.5 w-16 overflow-hidden rounded bg-sunken">
                      <div
                        className={cn('h-full', (m.margin ?? 0) < 0 ? 'bg-red-600' : 'bg-brand-600')}
                        style={{ width: `${(Math.abs(m.margin ?? 0) / maxMargin) * 100}%` }}
                      />
                    </div>
                    <span className="min-w-[44px] font-bold tabular-nums">{m.margin != null ? `${m.margin}%` : '—'}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
