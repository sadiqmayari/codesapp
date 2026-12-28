'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { useToast } from '@/components/toast';
import { Nothing, StateTag, Waiting } from '@/components/partner/parts';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { fmtDate, fmtDateTime } from '@/lib/utils';
import { openClientWorkspace, partnerClient, type PartnerClientDetail, type UsageBar } from '@/lib/agency';

const Back = () => <Link href="/partner" className="ou-back"><ArrowLeft size={19} /> Clients</Link>;

function Used({ label, bar }: { label: string; bar: UsageBar }) {
  const pct = bar.limit > 0 ? Math.min(100, Math.round((bar.used / bar.limit) * 100)) : 0;
  return (
    <div className="ou-used">
      <span><b>{label}</b><span>{bar.used.toLocaleString()} {bar.limit > 0 ? `of ${bar.limit.toLocaleString()}` : '(no limit)'}</span></span>
      {bar.limit > 0 ? <i className={pct >= 90 ? 'stop' : pct >= 75 ? 'wait' : ''}><em style={{ width: `${pct}%` }} /></i> : null}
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

  if (error) return <><Back /><p role="alert" className="ou-note stop">{error}</p></>;
  if (!data) return <><Back /><Waiting rows={4} /></>;

  return (
    <>
      <Back />
      <div className="ou-ph ou-client">
        <div>
          <h1>{data.name}</h1>
          <p>
            <StateTag s={data.status} /> {data.owner ? `${data.owner.name}, ${data.owner.email}` : 'No owner'}. Joined {fmtDate(data.createdAt)}
            {data.activatedAt ? `, live since ${fmtDate(data.activatedAt)}` : ''}.
          </p>
        </div>
        {data.canOpen ? (
          <button type="button" className="ou-btn go" onClick={open} disabled={opening}><ExternalLink size={19} /> {opening ? 'Opening…' : 'Open workspace'}</button>
        ) : (
          <p className="ou-note">{!data.accessEnabled ? 'The client turned off agency access.' : 'You can open it once CodesApp approves it.'}</p>
        )}
      </div>

      <div className="ou-twos">
        <section className="ou-card">
          <h2>What they use</h2>
          <Used label="Contacts" bar={data.usage.contacts} />
          <Used label="Templates" bar={data.usage.templates} />
          <Used label="Team members" bar={data.usage.users} />
        </section>
        <section className="ou-card ou-facts2">
          <h2>Plan and activity</h2>
          <dl>
            <div><dt>Plan</dt><dd>{data.plan ? <><span className="capitalize">{data.plan.name}</span>, {formatMoney(data.plan.price, data.plan.currency)} per {data.plan.period}</> : 'None'}</dd></div>
            <div><dt>Messages, last 30 days</dt><dd>{data.activity.messages30d.toLocaleString()}</dd></div>
            <div><dt>Messages sent this month</dt><dd>{data.usage.messagesThisMonth.toLocaleString()}</dd></div>
            <div><dt>AI replies this month</dt><dd>{data.usage.aiRequestsThisMonth.toLocaleString()}</dd></div>
            <div><dt>Last seen</dt><dd>{data.activity.lastSeenAt ? fmtDateTime(data.activity.lastSeenAt) : 'Never'}</dd></div>
          </dl>
        </section>
      </div>

      <section className="ou-card">
        <h2>Invoices</h2>
        <p className="ou-mut">The client pays CodesApp. You earn commission on each paid invoice.</p>
        {data.invoices.length === 0 ? (
          <Nothing title="No invoices yet" />
        ) : (
          <ul className="ou-rows">
            {data.invoices.map((i) => (
              <li key={i.id}>
                <span className="ou-grow">
                  <b>{i.number ?? `#${i.id}`}</b>
                  <span className="ou-mut">
                    Due {fmtDate(i.dueDate)}
                    {i.commission ? `. Your commission ${formatMoney(i.commission.amount, i.currency)}, ${i.commission.status === 'paid' ? 'paid out' : i.commission.status === 'void' ? 'void' : 'owed to you'}` : ''}
                  </span>
                </span>
                <span className="ou-amt"><b className="ou-code">{formatMoney(i.amount, i.currency)}</b><StateTag s={i.status} name={i.status === 'pending' ? 'Not paid yet' : undefined} /></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
