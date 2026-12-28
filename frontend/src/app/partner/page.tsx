'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Copy, ExternalLink, Search, X } from 'lucide-react';
import { usePartner } from '@/components/partner/partner-context';
import { GettingStarted, markLinkCopied } from '@/components/partner/getting-started';
import { Nothing, Pager, Seg, StateTag, Waiting } from '@/components/partner/parts';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { useDebouncedValue } from '@/lib/use-list-query';
import { fmtDate } from '@/lib/utils';
import { openClientWorkspace, partnerClients, referralLink, type PartnerClients } from '@/lib/agency';

export default function PartnerClientsPage() {
  const me = usePartner();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search, 300);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PartnerClients | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState<number | null>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const my = ++seq.current;
    setLoading(true);
    setError('');
    try {
      const res = await partnerClients({ search: q || undefined, status: status || undefined, page });
      if (my === seq.current) setData(res);
    } catch (e) {
      if (my === seq.current) setError(e instanceof ApiError ? e.userMessage : 'Could not load clients');
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [q, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => setPage(1), [q, status]);

  const link = me ? referralLink(me.agency.refCode) : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      if (me) markLinkCopied(me.agency.id);
      toast.success('Signup link copied');
    } catch {
      toast.error('Could not copy — select the link and copy it by hand.');
    }
  };

  const open = async (id: number) => {
    setOpening(id);
    try {
      await openClientWorkspace(id);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not open the workspace');
    } finally {
      setOpening(null);
    }
  };

  const counts = data?.statusCounts ?? {};
  const totalAll = (counts.active ?? 0) + (counts.pending ?? 0) + (counts.suspended ?? 0);
  const filtered = !!(q || status);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <>
      <div className="ou-ph"><h1>Your clients</h1><p>Workspaces your agency brought to CodesApp.</p></div>

      {me && data && (
        <GettingStarted agencyId={me.agency.id} commissionPct={me.agency.commissionPct} clients={totalAll} activeClients={counts.active ?? 0} />
      )}

      <section className="ou-slip ou-link">
        <div className="ou-slip-b">
          <h2>Your signup link</h2>
          <p className="ou-mut">Clients who sign up with it join your list. CodesApp approves each new workspace.</p>
        </div>
        <div className="ou-slip-s">
          <code className="ou-grow ou-cut" title={link}>{link}</code>
          <button type="button" className="ou-btn go sm" onClick={copy}><Copy size={18} /> Copy</button>
        </div>
      </section>

      <div className="ou-tools">
        <label className="ou-find-in">
          <Search size={19} aria-hidden="true" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find by name or owner email" aria-label="Find a client" />
          {search ? <button type="button" onClick={() => setSearch('')} aria-label="Clear"><X size={19} /></button> : null}
        </label>
        <Seg
          label="Show"
          value={status}
          onChange={setStatus}
          items={[['', 'All', totalAll], ['active', 'Live', counts.active ?? 0], ['pending', 'Waiting', counts.pending ?? 0], ['suspended', 'Suspended', counts.suspended ?? 0]]}
        />
      </div>

      {error && <p role="alert" className="ou-note stop">{error}</p>}

      {!data ? (
        loading ? <Waiting /> : null
      ) : data.rows.length === 0 ? (
        filtered ? (
          <Nothing title="No client matches">
            <button type="button" className="ou-lk" onClick={() => { setSearch(''); setStatus(''); }}>Show all clients</button>
          </Nothing>
        ) : (
          <Nothing title="No clients yet">Share your signup link. New clients appear here as soon as they sign up.</Nothing>
        )
      ) : (
        <ul className="ou-clients" aria-busy={loading}>
          {data.rows.map((r) => (
            <li key={r.id} className="ou-card">
              <div className="ou-row">
                <span className="ou-grow">
                  <Link href={`/partner/clients/${r.id}`} className="ou-name">{r.name}</Link>
                  <span className="ou-mut ou-cut">{r.owner?.email ?? 'No owner'}</span>
                </span>
                <StateTag s={r.status} />
              </div>
              <dl>
                <div><dt>Plan</dt><dd>{r.plan ? <><span className="capitalize">{r.plan.name}</span>, {formatMoney(r.plan.price, r.plan.currency)} a month</> : 'None'}</dd></div>
                <div><dt>Contacts</dt><dd>{r.contacts.toLocaleString()}{r.contactLimit > 0 ? ` of ${r.contactLimit.toLocaleString()}` : ''}</dd></div>
                <div><dt>Messages this month</dt><dd>{r.messagesThisMonth.toLocaleString()}</dd></div>
                {r.unpaid.count > 0 ? (
                  <div className="wait"><dt>{r.unpaid.count} unpaid invoice{r.unpaid.count === 1 ? '' : 's'}</dt><dd>{formatMoney(r.unpaid.amount, r.plan?.currency)}</dd></div>
                ) : null}
              </dl>
              <div className="ou-row ou-end">
                <span className="ou-grow ou-mut ou-sm">Joined {fmtDate(r.createdAt)}</span>
                {r.canOpen ? (
                  <button type="button" className="ou-btn sm" disabled={opening === r.id} onClick={() => open(r.id)}>
                    <ExternalLink size={18} /> {opening === r.id ? 'Opening…' : 'Open workspace'}
                  </button>
                ) : (
                  <span className="ou-mut ou-sm">{!r.accessEnabled ? 'The client turned access off' : r.status === 'suspended' ? 'Suspended' : 'Opens once approved'}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} pages={pages} onPage={setPage} />
    </>
  );
}
