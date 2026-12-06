'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { SideSheet } from '@/components/ui/side-sheet';
import { SkeletonRows } from '@/components/ui/skeleton';
import { formatMoney } from '@/lib/money';
import { fmtDate } from '@/lib/utils';
import { getPnlLine, PLATFORM_LABEL, type CostsToCheck, type PerOrderDetail, type PnlQuery } from '@/lib/pnl';

type AnyRow = Record<string, unknown>;
type LineData = { key: string; rows?: AnyRow[]; approved?: boolean; perOrder?: PerOrderDetail[] } & Partial<CostsToCheck>;

const s = (v: unknown) => (v == null || v === '' ? '—' : String(v));

/** Side sheet behind one P&L line: campaigns, statements, payslips, expenses, returns, costs. */
export function LineSheet({
  line,
  query,
  currency,
  onClose,
}: {
  line: { key: string; label: string } | null;
  query: PnlQuery;
  currency: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<LineData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const key = line?.key ?? null;

  useEffect(() => {
    if (!key) return;
    let alive = true;
    setData(null);
    setErr(null);
    getPnlLine<LineData>(key, query)
      .then((d) => alive && setData(d))
      .catch(() => alive && setErr('Could not load the details.'));
    return () => {
      alive = false;
    };
  }, [key, query]);

  const m = (v: unknown) => formatMoney(Number(v ?? 0), currency);
  const table = (head: string[], body: React.ReactNode[][], right: number[] = []) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-muted">
            {head.map((h, i) => (
              <th key={h} scope="col" className={`py-2 pr-3 font-semibold ${right.includes(i) ? 'text-right' : 'text-left'}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((r, ri) => (
            <tr key={ri} className="border-b border-line/60">
              {r.map((c, i) => (
                <td key={i} className={`py-2 pr-3 ${right.includes(i) ? 'text-right tabular-nums' : ''}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  let body: React.ReactNode = null;
  if (err) body = <p className="text-sm text-red-700">{err}</p>;
  else if (!data) body = <SkeletonRows rows={6} />;
  else {
    const rows = data.rows ?? [];
    switch (data.key) {
      case 'ad_spend':
      case 'ad_tax':
        body = table(
          ['Platform', 'Campaign', 'Spend', 'Tax'],
          rows.map((r) => [PLATFORM_LABEL[String(r.platform)] ?? s(r.platform), s(r.campaign), m(r.spend), m(r.tax)]),
          [2, 3],
        );
        break;
      case 'delivery':
        body = table(
          ['Courier', 'Statement', 'Date', 'COD', 'Charges', 'Paid'],
          rows.map((r) => [s(r.courier), s(r.number), fmtDate(String(r.date)), m(r.cod), m(r.charges), m(r.paid)]),
          [3, 4, 5],
        );
        break;
      case 'payment_fees':
        body = table(
          ['Gateway', 'Period', 'Paid', 'Fees', 'Tax', 'Received'],
          rows.map((r) => [s(r.gateway), `${fmtDate(String(r.period_start))} – ${fmtDate(String(r.period_end))}`, m(r.gross), m(r.fees), m(r.wht_st), m(r.received)]),
          [2, 3, 4, 5],
        );
        break;
      case 'payroll':
        body = (
          <>
            <p className="mb-3 text-sm text-muted">
              {data.approved ? 'Approved payroll run.' : 'Draft — the run for this month is not approved yet.'}{' '}
              <Link href="/team-chat?view=attendance&tab=payroll" className="font-semibold text-brand-700 hover:underline">Open payroll</Link>
            </p>
            {table(['Person', 'Gross', 'Deductions', 'Net pay'], rows.map((r) => [s(r.name), m(r.gross), m(r.deductions), m(r.net)]), [1, 2, 3])}
          </>
        );
        break;
      case 'expenses':
        body = (
          <>
            {(data.perOrder ?? []).length > 0 && (
              <div className="mb-3 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">
                {(data.perOrder ?? []).map((p) => (
                  <p key={p.categoryId}>
                    <b>{p.category}</b>: {m(p.rate)} × {p.parcels.toLocaleString()} shipped parcels = <b>{m(p.amount)}</b>. Its bills below ({m(p.bills)}) count in the Cash view, not here.
                  </p>
                ))}
              </div>
            )}
            {table(
              ['Date', 'Category', 'Paid to', 'Amount'],
              rows.map((r) => [fmtDate(String(r.incurred_on)), s(r.category), s(r.vendor), m(r.amount)]),
              [3],
            )}
            <Link href="/pnl/expenses" className="mt-3 inline-block text-sm font-semibold text-brand-700 hover:underline">Manage expenses →</Link>
          </>
        );
        break;
      case 'unfulfilled_gross':
        body = (
          <>
            <p className="mb-3 text-sm text-muted">Orders placed this period that aren&apos;t cancelled and haven&apos;t been booked with a courier yet (newest first).</p>
            {table(
              ['Order', 'Placed', 'Discount', 'Value'],
              rows.map((r) => [r.order ? <Link key="o" href={`/orders/${String(r.order).replace('#', '')}`} className="hover:underline">{String(r.order)}</Link> : '—', fmtDate(String(r.placedAt)), m(r.discount), m(r.value)]),
              [2, 3],
            )}
          </>
        );
        break;
      case 'returns':
        body = (
          <>
            <p className="mb-3 text-sm text-muted">Parcels physically received back — the same list as the Returns received sheet.</p>
            {table(
              ['Order', 'Courier', 'Received', 'Value'],
              rows.map((r) => [r.order ? <Link key="o" href={`/orders/${String(r.order).replace('#', '')}`} className="hover:underline">{String(r.order)}</Link> : '—', s(r.courier), fmtDate(String(r.receivedAt)), m(r.value)]),
              [3],
            )}
          </>
        );
        break;
      case 'cogs':
        body = (
          <>
            <p className="mb-3 text-sm text-muted">
              Product cost uses each item&apos;s cost in Inventory. {data.high ?? 0} of {data.total ?? 0} products cost more than 30% of their price
              {data.missing ? ` and ${data.missing} have no cost` : ''}.
            </p>
            {table(
              ['Product', 'Price', 'Cost', 'Cost %'],
              (data.items ?? []).map((p) => [p.name, m(p.price), m(p.cost), p.pct != null ? `${p.pct}%` : '—']),
              [1, 2, 3],
            )}
            <Link href="/inventory" className="mt-3 inline-block text-sm font-semibold text-brand-700 hover:underline">Fix costs in Inventory →</Link>
          </>
        );
        break;
      default:
        body = null;
    }
    if (body && rows.length === 0 && data.key !== 'cogs' && data.key !== 'payroll')
      body = <p className="text-sm text-muted">Nothing in this period.</p>;
  }

  return (
    <SideSheet open={!!line} onClose={onClose} title={line?.label ?? ''} width="lg">
      {body}
    </SideSheet>
  );
}
