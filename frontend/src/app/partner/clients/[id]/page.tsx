'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { useToast } from '@/components/toast';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { fmtDate, fmtDateTime } from '@/lib/utils';
import { openClientWorkspace, partnerClient, type PartnerClientDetail, type UsageBar } from '@/lib/agency';

const STATUS_TONE: Record<string, BadgeTone> = { active: 'success', pending: 'warn', suspended: 'danger', paid: 'success', overdue: 'danger', cancelled: 'neutral', earned: 'violet', void: 'neutral' };

function Bar({ label, bar }: { label: string; bar: UsageBar }) {
  const pct = bar.limit > 0 ? Math.min(100, Math.round((bar.used / bar.limit) * 100)) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium text-ink">{label}</span>
        <span className="text-muted">
          {bar.used.toLocaleString()} {bar.limit > 0 ? `/ ${bar.limit.toLocaleString()}` : '· unlimited'}
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-sunken">
        <div className={pct >= 90 ? 'h-full bg-red-500' : pct >= 75 ? 'h-full bg-amber-500' : 'h-full bg-brand-500'} style={{ width: `${bar.limit > 0 ? pct : 0}%` }} />
      </div>
    </div>
  );
}

export default function PartnerClientPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const toast = useToast();
  const [data, setData] = useState<PartnerClientDetail | null>(null);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    let cancelled = false;
    partnerClient(id)
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(e instanceof ApiError ? e.userMessage : 'Could not load this client'));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const open = async () => {
    setOpening(true);
    try {
      await openClientWorkspace(id);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not open the workspace');
    } finally {
      setOpening(false);
    }
  };

  if (error) {
    return (
      <div className="space-y-4">
        <Link href="/partner" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Clients</Link>
        <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      </div>
    );
  }
  if (!data) return <Card className="p-4"><SkeletonRows rows={6} /></Card>;

  return (
    <div className="space-y-5">
      <Link href="/partner" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Clients</Link>

      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">{data.name}</h1>
            <Badge tone={STATUS_TONE[data.status] ?? 'neutral'}>{data.status === 'pending' ? 'Waiting for approval' : data.status}</Badge>
          </div>
          <p className="text-sm text-muted">
            {data.owner ? `${data.owner.name} · ${data.owner.email}` : 'No owner'} · joined {fmtDate(data.createdAt)}
            {data.activatedAt && ` · active since ${fmtDate(data.activatedAt)}`}
          </p>
        </div>
        {data.canOpen ? (
          <Button onClick={open} loading={opening}><ExternalLink className="h-4 w-4" /> Open workspace</Button>
        ) : (
          <span className="rounded-lg bg-sunken px-3 py-2 text-xs text-muted">
            {!data.accessEnabled ? 'The client turned off agency access.' : 'You can open it once CodesApp approves it.'}
          </span>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader title="Plan" />
          <CardBody>
            {data.plan ? (
              <>
                <div className="text-lg font-bold capitalize text-ink">{data.plan.name}</div>
                <div className="text-sm text-muted">{formatMoney(data.plan.price, data.plan.currency)} per {data.plan.period}</div>
              </>
            ) : <span className="text-sm text-muted">—</span>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Activity" description="Last 30 days" />
          <CardBody className="space-y-1 text-sm">
            <div className="text-ink"><b>{data.activity.messages30d.toLocaleString()}</b> messages</div>
            <div className="text-muted">Last seen {data.activity.lastSeenAt ? fmtDateTime(data.activity.lastSeenAt) : 'never'}</div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="This month" />
          <CardBody className="space-y-1 text-sm">
            <div className="text-ink"><b>{data.usage.messagesThisMonth.toLocaleString()}</b> messages sent</div>
            <div className="text-ink"><b>{data.usage.aiRequestsThisMonth.toLocaleString()}</b> AI replies</div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Plan usage" />
        <CardBody className="grid gap-4 md:grid-cols-3">
          <Bar label="Contacts" bar={data.usage.contacts} />
          <Bar label="Templates" bar={data.usage.templates} />
          <Bar label="Team members" bar={data.usage.users} />
        </CardBody>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Invoices" description="The client pays CodesApp. You earn commission on each paid invoice." />
        {data.invoices.length === 0 ? (
          <div className="px-5 pb-5 text-sm text-muted">No invoices yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead>
                <tr className="border-y border-line bg-sunken text-left text-xs font-semibold uppercase tracking-wide text-muted">
                  <th className="px-4 py-2">Invoice</th>
                  <th className="px-4 py-2">Amount</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2">Due</th>
                  <th className="px-4 py-2">Your commission</th>
                </tr>
              </thead>
              <tbody>
                {data.invoices.map((i) => (
                  <tr key={i.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5 font-medium text-ink">{i.number ?? `#${i.id}`}</td>
                    <td className="px-4 py-2.5 text-ink">{formatMoney(i.amount, i.currency)}</td>
                    <td className="px-4 py-2.5"><Badge tone={STATUS_TONE[i.status] ?? 'neutral'}>{i.status}</Badge></td>
                    <td className="px-4 py-2.5 text-muted">{fmtDate(i.dueDate)}</td>
                    <td className="px-4 py-2.5">
                      {i.commission ? (
                        <span className="text-ink">
                          {formatMoney(i.commission.amount, i.currency)}{' '}
                          <span className="text-xs text-muted">({i.commission.status === 'paid' ? 'paid out' : i.commission.status === 'void' ? 'void' : 'owed'})</span>
                        </span>
                      ) : <span className="text-xs text-muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
