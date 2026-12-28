'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { usePartner } from '@/components/partner/partner-context';
import { Nothing, Pager, Seg, StateTag, Waiting } from '@/components/partner/parts';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { fmtDate } from '@/lib/utils';
import { downloadCommissionsCsv, partnerCommissions, type CommissionList } from '@/lib/agency';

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
    <>
      <div className="ou-ph ou-client">
        <div>
          <h1>Commission</h1>
          <p>You earn {me?.agency.commissionPct ?? 0}% of every client invoice once the client pays it.</p>
        </div>
        <button type="button" className="ou-btn sm" onClick={() => downloadCommissionsCsv().catch(() => toast.error('Download failed'))}><Download size={18} /> Export CSV</button>
      </div>

      {totals.length > 0 ? (
        <div className="ou-owed">
          {totals.map(([cur, t]) => (
            <section key={cur} className="ou-card">
              <h2>Owed to you</h2>
              <b className="ou-code">{formatMoney(t.earned, cur)}</b>
              <p className="ou-mut">{formatMoney(t.paid, cur)} paid out so far, {formatMoney(t.total, cur)} earned in total.</p>
            </section>
          ))}
        </div>
      ) : null}

      <Seg label="Show" value={status} onChange={setStatus} items={[['', 'All'], ['earned', 'Owed to you'], ['paid', 'Paid out']]} />

      {error && <p role="alert" className="ou-note stop">{error}</p>}

      {!data ? (
        loading ? <Waiting /> : null
      ) : data.rows.length === 0 ? (
        status ? <Nothing title={status === 'paid' ? 'Nothing paid out yet' : 'Nothing owed right now'} /> : <Nothing title="No commission yet">It appears here when one of your clients pays an invoice.</Nothing>
      ) : (
        <section className="ou-card">
          <ul className="ou-rows" aria-busy={loading}>
            {data.rows.map((r) => (
              <li key={r.id}>
                <span className="ou-grow">
                  <b><Link href={`/partner/clients/${r.clientId}`}>{r.clientName}</Link></b>
                  <span className="ou-mut">{fmtDate(r.createdAt)}. {r.pct}% of {formatMoney(r.invoiceAmount, r.currency)}{r.invoiceNumber ? `, invoice ${r.invoiceNumber}` : ''}</span>
                </span>
                <span className="ou-amt">
                  <b className="ou-code">{formatMoney(r.amount, r.currency)}</b>
                  <StateTag s={r.status} name={r.status === 'paid' ? `Paid${r.paidAt ? ` ${fmtDate(r.paidAt)}` : ''}` : undefined} />
                  {r.payoutRef ? <span className="ou-mut ou-sm">Ref {r.payoutRef}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Pager page={page} pages={pages} onPage={setPage} />
    </>
  );
}
