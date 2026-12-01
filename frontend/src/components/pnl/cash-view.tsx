'use client';

import { Info } from 'lucide-react';
import { Card, CardHeader } from '@/components/ui/card';
import { CourierLogo, type CourierBrand } from '@/components/icons/brand-logo';
import { formatMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import { PLATFORM_LABEL, type PnlCash } from '@/lib/pnl';

export function CashView({ c }: { c: PnlCash }) {
  const m = (v: number) => formatMoney(v, c.currency);
  type Row = { label: string; sub?: string; amount?: string; kind: 'head' | 'in' | 'out' | 'info' | 'total' | 'final' };
  const adBy = Object.entries(c.out.adSpendBy).map(([p, v]) => `${PLATFORM_LABEL[p] ?? p} ${m(v)}`).join(' · ');
  const rows: Row[] = [
    { label: 'Money in', kind: 'head' },
    {
      label: 'Courier COD transfers',
      sub: `${m(c.in.courier.cod)} collected, less ${m(c.in.courier.charges)} courier charges · ${c.in.courier.statements} statements`,
      amount: m(c.in.courier.paid),
      kind: 'in',
    },
    {
      label: 'PayFast card payouts',
      sub: `${m(c.in.payfast.gross)} paid, less ${m(c.in.payfast.fees)} fees and ${m(c.in.payfast.tax)} tax`,
      amount: m(c.in.payfast.received),
      kind: 'in',
    },
    { label: 'Total in', amount: m(c.in.total), kind: 'total' },
    { label: 'Money out', kind: 'head' },
    { label: 'Ad spend', sub: adBy || undefined, amount: m(c.out.adSpend), kind: 'out' },
    { label: 'Tax on ad spend', amount: m(c.out.adTax), kind: 'out' },
    {
      label: 'Payroll',
      sub: c.out.payrollRuns.length ? `Runs marked paid: ${c.out.payrollRuns.join(', ')}` : 'Counts once a payroll run is marked paid',
      amount: m(c.out.payroll),
      kind: 'out',
    },
    {
      label: 'Expenses paid',
      sub: Object.keys(c.out.expensesBy).length ? Object.entries(c.out.expensesBy).map(([k, v]) => `${k} ${m(v)}`).join(' · ') : 'Nothing marked paid yet',
      amount: m(c.out.expenses),
      kind: 'out',
    },
    { label: 'Stock purchases', sub: 'From purchase orders once suppliers are paid', amount: 'not tracked', kind: 'info' },
    { label: 'Total out', amount: m(c.out.total), kind: 'total' },
    { label: 'Net cash', amount: m(c.net), kind: 'final' },
  ];
  const maxRate = Math.max(1, ...c.couriers.map((x) => (x.cod > 0 ? x.charges / x.cod : 0)));
  const tot = c.couriers.reduce(
    (a, x) => ({ statements: a.statements + x.statements, cod: a.cod + x.cod, charges: a.charges + x.charges, paid: a.paid + x.paid }),
    { statements: 0, cod: 0, charges: 0, paid: 0 },
  );
  const tile = (label: string, value: string, sub: string, dark?: boolean, bad?: boolean) => (
    <div className={cn('flex flex-col gap-1.5 rounded-xl p-4', dark ? 'bg-navy text-white' : 'border border-line bg-surface')}>
      <span className={cn('text-xs font-semibold', dark ? 'text-white/70' : 'text-muted')}>{label}</span>
      <span className={cn('text-2xl font-extrabold tabular-nums', bad && !dark && 'text-orange-800')}>{value}</span>
      <span className={cn('text-xs', dark ? 'font-semibold text-orange-300' : 'text-muted')}>{sub}</span>
    </div>
  );
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {tile('Money in', m(c.in.total), `${c.in.courier.statements} courier statements + ${c.in.payfast.payouts} PayFast payouts`)}
        {tile('Money out', m(c.out.total), 'Ads + ad tax + payroll + expenses · stock purchases not tracked', false, true)}
        {tile('Net cash', m(c.net), 'Before paying suppliers for stock', true)}
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <Card className="min-w-0 flex-[1_1_440px] overflow-hidden">
          <CardHeader title="Cash statement" />
          <table className="w-full text-sm">
            <tbody>
              {rows.map((r, i) => (
                <tr
                  key={i}
                  className={cn('border-t border-line', r.kind === 'head' && 'bg-sunken', r.kind === 'final' && (c.net < 0 ? 'bg-red-50' : 'bg-brand-50'))}
                >
                  <td
                    className={cn(
                      'px-5 py-2.5',
                      r.kind === 'head' && 'text-xs font-extrabold uppercase tracking-wide text-muted',
                      (r.kind === 'total' || r.kind === 'final') && 'font-extrabold',
                      (r.kind === 'in' || r.kind === 'out') && 'pl-8 font-semibold',
                      r.kind === 'info' && 'pl-8 text-[13px] text-muted',
                    )}
                  >
                    {r.label}
                    {r.sub && <div className="text-xs font-medium text-muted">{r.sub}</div>}
                  </td>
                  <td
                    className={cn(
                      'px-5 py-2.5 text-right tabular-nums',
                      (r.kind === 'total' || r.kind === 'final') && 'font-extrabold',
                      r.kind === 'out' && 'text-orange-800',
                      r.kind === 'final' && (c.net < 0 ? 'text-red-700' : 'text-brand-700'),
                      r.kind === 'info' && 'text-xs text-muted',
                    )}
                  >
                    {r.amount ?? ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card className="min-w-0 flex-[1_1_520px] overflow-hidden">
          <CardHeader title="Delivery charges by courier" description="Statements received this period · charges include fuel surcharge and taxes" />
          {c.couriers.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-muted">No courier statements received in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="bg-sunken text-right text-xs text-muted">
                    <th scope="col" className="px-5 py-2.5 text-left">Courier</th>
                    <th scope="col" className="px-3 py-2.5">COD collected</th>
                    <th scope="col" className="px-3 py-2.5">Charges</th>
                    <th scope="col" className="px-3 py-2.5">Paid to you</th>
                    <th scope="col" className="px-5 py-2.5">Charges % of COD</th>
                  </tr>
                </thead>
                <tbody>
                  {c.couriers.map((x) => {
                    const rate = x.cod > 0 ? x.charges / x.cod : 0;
                    return (
                      <tr key={x.courier} className="border-t border-line text-right">
                        <th scope="row" className="px-5 py-2.5 text-left font-bold">
                          <span className="flex items-center gap-2">
                            {x.courier !== 'manual' && <CourierLogo courier={x.courier as CourierBrand} size="xs" />}
                            <span>
                              {x.name}
                              <span className="block text-xs font-medium text-muted">{x.statements} statements</span>
                            </span>
                          </span>
                        </th>
                        <td className="px-3 py-2.5 tabular-nums">{m(x.cod)}</td>
                        <td className="px-3 py-2.5 tabular-nums text-orange-800">{m(x.charges)}</td>
                        <td className="px-3 py-2.5 font-bold tabular-nums">{m(x.paid)}</td>
                        <td className="px-5 py-2.5">
                          <div className="flex items-center justify-end gap-2">
                            <div className="h-1.5 w-20 overflow-hidden rounded bg-sunken">
                              <div className={cn('h-full', rate / maxRate > 0.75 ? 'bg-orange-400' : 'bg-brand-600')} style={{ width: `${(rate / maxRate) * 100}%` }} />
                            </div>
                            <span className="min-w-[44px] font-bold tabular-nums">{(rate * 100).toFixed(1)}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="border-t border-line bg-sunken text-right font-extrabold">
                    <th scope="row" className="px-5 py-2.5 text-left">All couriers <span className="block text-xs font-medium text-muted">{tot.statements} statements</span></th>
                    <td className="px-3 py-2.5 tabular-nums">{m(tot.cod)}</td>
                    <td className="px-3 py-2.5 tabular-nums text-orange-800">{m(tot.charges)}</td>
                    <td className="px-3 py-2.5 tabular-nums">{m(tot.paid)}</td>
                    <td className="px-5 py-2.5 tabular-nums">{tot.cod > 0 ? `${((tot.charges / tot.cod) * 100).toFixed(1)}%` : '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="flex gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <p>
          Courier money received this month pays for orders placed earlier, so this view won&apos;t match the Profit view. Use it to check the bank;
          use the Profit view to judge how profitable the month was.
        </p>
      </div>
    </div>
  );
}
