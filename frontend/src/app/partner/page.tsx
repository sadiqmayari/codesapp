'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Building2, Copy, ExternalLink, Link2 } from 'lucide-react';
import { usePartner } from '@/components/partner/partner-context';
import { GettingStarted, markLinkCopied } from '@/components/partner/getting-started';
import { useToast } from '@/components/toast';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, NoResults } from '@/components/ui/empty-state';
import { SearchInput } from '@/components/ui/search-input';
import { SkeletonRows } from '@/components/ui/skeleton';
import { CountUp } from '@/components/motion/count-up';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { useDebouncedValue } from '@/lib/use-list-query';
import { cn, fmtDate } from '@/lib/utils';
import { openClientWorkspace, partnerClients, referralLink, type PartnerClients } from '@/lib/agency';

const STATUS_TONE: Record<string, BadgeTone> = { active: 'success', pending: 'warn', suspended: 'danger' };
const FILTERS = [
  { key: '', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'pending', label: 'Waiting for approval' },
  { key: 'suspended', label: 'Suspended' },
];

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
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-xl font-bold text-ink">Your clients</h1>
          <p className="text-sm text-muted">Workspaces your agency brought to CodesApp. Only your clients are shown here.</p>
        </div>
      </div>

      {me && data && (
        <GettingStarted
          agencyId={me.agency.id}
          commissionPct={me.agency.commissionPct}
          clients={totalAll}
          activeClients={counts.active ?? 0}
        />
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: 'All clients', value: totalAll },
          { label: 'Active', value: counts.active ?? 0 },
          { label: 'Waiting for approval', value: counts.pending ?? 0 },
        ].map((t) => (
          <Card key={t.label} className="p-4">
            <div className="text-xs font-medium text-muted">{t.label}</div>
            <div className="mt-1 text-2xl font-bold text-ink">
              <CountUp value={String(t.value)} />
            </div>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
            <Link2 className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-ink">Your signup link</div>
            <div className="truncate text-xs text-muted" title={link}>
              Clients who sign up with this link are added to your list. CodesApp approves each new workspace.
            </div>
            <code className="mt-1 block truncate rounded bg-sunken px-2 py-1 text-xs text-ink">{link}</code>
          </div>
          <Button variant="secondary" size="sm" onClick={copy}>
            <Copy className="h-4 w-4" /> Copy link
          </Button>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search by name or owner email" className="w-full sm:w-72" loading={loading && !!data} />
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.key || 'all'}
              onClick={() => setStatus(f.key)}
              className={cn(
                'rounded-full px-3 py-1.5 text-xs font-semibold',
                status === f.key ? 'bg-brand-600 text-white' : 'bg-surface text-muted ring-1 ring-line hover:text-ink',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

      <Card className="overflow-hidden">
        {loading && !data ? (
          <div className="p-4">
            <SkeletonRows rows={5} />
          </div>
        ) : !data || data.rows.length === 0 ? (
          filtered ? (
            <NoResults query={q} noun="clients" onClear={() => { setSearch(''); setStatus(''); }} />
          ) : (
            <EmptyState icon={Building2} title="No clients yet" description="Share your signup link. New clients appear here as soon as they sign up." />
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-line bg-sunken text-left text-xs font-semibold uppercase tracking-wide text-muted">
                  <th className="px-4 py-2.5">Client</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Plan</th>
                  <th className="px-4 py-2.5">Contacts</th>
                  <th className="px-4 py-2.5">Messages this month</th>
                  <th className="px-4 py-2.5">Unpaid</th>
                  <th className="px-4 py-2.5 text-right">Workspace</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0 hover:bg-sunken/60">
                    <td className="px-4 py-3">
                      <Link href={`/partner/clients/${r.id}`} className="font-semibold text-ink hover:text-brand-700">
                        {r.name}
                      </Link>
                      <div className="text-xs text-muted">
                        {r.owner?.email ?? '—'} · joined {fmtDate(r.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>{r.status === 'pending' ? 'Waiting for approval' : r.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-ink">
                      {r.plan ? (
                        <>
                          <div className="capitalize">{r.plan.name}</div>
                          <div className="text-xs text-muted">{formatMoney(r.plan.price, r.plan.currency)}/mo</div>
                        </>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3 text-ink">
                      {r.contacts.toLocaleString()}
                      {r.contactLimit > 0 && <span className="text-xs text-muted"> / {r.contactLimit.toLocaleString()}</span>}
                    </td>
                    <td className="px-4 py-3 text-ink">{r.messagesThisMonth.toLocaleString()}</td>
                    <td className="px-4 py-3">
                      {r.unpaid.count > 0 ? (
                        <Badge tone="warn">
                          {r.unpaid.count} · {formatMoney(r.unpaid.amount, r.plan?.currency)}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted">None</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.canOpen ? (
                        <Button size="sm" variant="secondary" loading={opening === r.id} onClick={() => open(r.id)}>
                          <ExternalLink className="h-4 w-4" /> Open
                        </Button>
                      ) : (
                        <span className="text-xs text-muted" title={!r.accessEnabled ? 'The client turned off agency access' : 'Opens once CodesApp approves it'}>
                          {!r.accessEnabled ? 'Access off' : 'Not active yet'}
                        </span>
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
