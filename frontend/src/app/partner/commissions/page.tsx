'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Download, Wallet } from 'lucide-react';
import { usePartner } from '@/components/partner/partner-context';
import { useToast } from '@/components/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { cn, fmtDate } from '@/lib/utils';
import { downloadCommissionsCsv, partnerCommissions, type CommissionList } from '@/lib/agency';

const FILTERS = [
  { key: '', label: 'All' },
  { key: 'earned', label: 'Owed to you' },
  { key: 'paid', label: 'Paid out' },
];

export default function PartnerCommissionsPage() {
  const me = usePartner();
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CommissionList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const seq = useRef(0);

  const load = useCallback(async () => {
    const my = ++seq.current;
    setLoading(true);
    try {
      const res = await partnerCommissions({ status: status || undefined, page });
      if (my === seq.current) { setData(res); setError(''); }
    } catch (e) {
      if (my === seq.current) setError(e instanceof ApiError ? e.userMessage : 'Could not load commissions');
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [status, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => setPage(1), [status]);

  const totals = Object.entries(data?.totals ?? {});
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-xl font-bold text-ink">Commissions</h1>
          <p className="text-sm text-muted">
            You earn {me?.agency.commissionPct ?? 0}% of every client invoice once the client pays it. CodesApp pays out what is owed.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => downloadCommissionsCsv().catch(() => toast.error('Download failed'))}>
          <Download className="h-4 w-4" /> Export CSV
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {(totals.length ? totals : [['PKR', { earned: 0, paid: 0, total: 0 }] as const]).flatMap(([cur, t]) => [
          <Card key={`${cur}-o`} className="p-4">
            <div className="text-xs font-medium text-muted">Owed to you</div>
            <div className="mt-1 text-2xl font-bold text-violet-700">{formatMoney(t.earned, cur)}</div>
          </Card>,
          <Card key={`${cur}-p`} className="p-4">
            <div className="text-xs font-medium text-muted">Paid out</div>
            <div className="mt-1 text-2xl font-bold text-ink">{formatMoney(t.paid, cur)}</div>
          </Card>,
          <Card key={`${cur}-t`} className="p-4">
            <div className="text-xs font-medium text-muted">Earned in total</div>
            <div className="mt-1 text-2xl font-bold text-ink">{formatMoney(t.total, cur)}</div>
          </Card>,
        ])}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.key || 'all'}
            onClick={() => setStatus(f.key)}
            className={cn('rounded-full px-3 py-1.5 text-xs font-semibold', status === f.key ? 'bg-brand-600 text-white' : 'bg-surface text-muted ring-1 ring-line hover:text-ink')}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

      <Card className="overflow-hidden">
        {loading && !data ? (
          <div className="p-4"><SkeletonRows rows={5} /></div>
        ) : !data || data.rows.length === 0 ? (
          <EmptyState icon={Wallet} title="No commission yet" description="Commission appears here when one of your clients pays an invoice." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-line bg-sunken text-left text-xs font-semibold uppercase tracking-wide text-muted">
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Client</th>
                  <th className="px-4 py-2.5">Invoice</th>
                  <th className="px-4 py-2.5">Invoice amount</th>
                  <th className="px-4 py-2.5">Commission</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5 text-muted">{fmtDate(r.createdAt)}</td>
                    <td className="px-4 py-2.5">
                      <Link href={`/partner/clients/${r.clientId}`} className="font-medium text-ink hover:text-brand-700">{r.clientName}</Link>
                    </td>
                    <td className="px-4 py-2.5 text-muted">{r.invoiceNumber ?? '—'}</td>
                    <td className="px-4 py-2.5 text-ink">{formatMoney(r.invoiceAmount, r.currency)}</td>
                    <td className="px-4 py-2.5 font-semibold text-ink">
                      {formatMoney(r.amount, r.currency)} <span className="text-xs font-normal text-muted">({r.pct}%)</span>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.status === 'paid' ? (
                        <Badge tone="success" title={r.payoutRef ?? ''}>Paid {r.paidAt ? fmtDate(r.paidAt) : ''}</Badge>
                      ) : r.status === 'void' ? (
                        <Badge>Void</Badge>
                      ) : (
                        <Badge tone="violet">Owed</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {data && pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span className="text-muted">Page {page} of {pages}</span>
          <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}
