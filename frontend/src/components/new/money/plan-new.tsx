'use client';

/**
 * Plan and invoices in the new design. Presentation only: the billing page
 * owns the data, the plan-change panel and the invoice dialog.
 */
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { formatMoney, perPeriod } from '@/lib/money';
import { fmtDate } from '@/lib/utils';
import type { BillingSubscription, Invoice, InvoiceStatus } from '@/lib/crm-types';
import { Paper, Tag, num } from './parts';

const TONE: Record<InvoiceStatus, 'go' | 'wait' | 'stop' | undefined> = { paid: 'go', pending: 'wait', overdue: 'stop', cancelled: undefined };
const SAY: Record<InvoiceStatus, string> = { paid: 'Paid', pending: 'To pay', overdue: 'Late', cancelled: 'Cancelled' };

function Use({ label, value, limit }: { label: string; value: number; limit: number | null }) {
  const has = limit != null && limit > 0;
  const pct = has ? Math.min(100, Math.round((value / (limit as number)) * 100)) : 0;
  return (
    <div>
      <div className="nkm-row nkm-between nkm-base">
        <span className="nkm-b">{label}</span>
        <span className="nk-code" style={{ fontSize: 22 }}>
          {num(value)}
          {has ? <span className="nk-muted" style={{ fontSize: 16 }}> of {num(limit)}</span> : null}
        </span>
      </div>
      {has ? (
        <>
          <div className="nk-meter" style={{ marginTop: 6 }}>
            <b className={pct >= 100 ? 'stop' : pct >= 90 ? 'wait' : 'ink'} style={{ width: `${pct}%` }} />
          </div>
          <small>{pct >= 100 ? 'Limit reached' : `${pct} of every 100 used`}</small>
        </>
      ) : (
        <small>{limit === 0 ? 'No limit on your plan' : 'Counted, not limited'}</small>
      )}
    </div>
  );
}

export function PlanNew({
  sub,
  planChange,
  rows,
  loading,
  status,
  statuses,
  onStatus,
  page,
  pages,
  total,
  onPage,
  onView,
  currencyOf,
}: {
  sub: BillingSubscription | null;
  planChange: ReactNode;
  rows: Invoice[];
  loading: boolean;
  status: 'all' | InvoiceStatus;
  statuses: Array<'all' | InvoiceStatus>;
  onStatus: (s: 'all' | InvoiceStatus) => void;
  page: number;
  pages: number;
  total: number;
  onPage: (p: number) => void;
  onView: (inv: Invoice) => void;
  currencyOf: (inv: Invoice) => string;
}) {
  return (
    <>
      <div className="nk-head">
        <div>
          <h1>Plan</h1>
          <p>Your CodesApp plan, what you have used and your invoices.</p>
        </div>
      </div>

      <div className="nk-grid">
        <div className="nk-stack">
          <div className="nkm-plan">
            <p className="nkm-lbl">Your plan</p>
            {sub ? (
              <>
                <h2>{sub.plan}</h2>
                <p>
                  {formatMoney(sub.monthlyPrice, sub.currency)} {perPeriod(sub.billingPeriod)}
                </p>
              </>
            ) : (
              <p style={{ marginTop: 8 }}>Loading your plan.</p>
            )}
          </div>
          <Paper>{planChange}</Paper>
        </div>

        <div className="nk-stack">
          {sub && (
            <Paper title="Used so far">
              <div className="nkm-use">
                <Use label="Contacts" value={sub.usage.contactsStored} limit={sub.limits.contactLimit} />
                <Use label="Templates" value={sub.usage.templatesUsed} limit={sub.limits.templateLimit} />
                <Use label="Messages sent" value={sub.usage.messagesSent} limit={null} />
                <Use label="Webhook calls" value={sub.usage.webhookCalls} limit={null} />
              </div>
            </Paper>
          )}
          {sub?.aiUsage && (
            <Paper title="AI use this billing cycle">
              <div className="nkm-row nkm-between nkm-base nkm-wrap">
                <span className="nkm-say nk-muted nk-sm">
                  Counted in US dollars and added to your next invoice in your plan currency
                  {sub.aiUsage.nextInvoiceDate ? `, around ${new Date(sub.aiUsage.nextInvoiceDate).toLocaleDateString()}` : ''}.
                </span>
                <span className="nk-code" style={{ fontSize: 30 }}>{formatMoney(sub.aiUsage.billedCents / 100, 'USD')}</span>
              </div>
            </Paper>
          )}
        </div>
      </div>

      <div className="nkm-chips" role="group" aria-label="Which invoices">
        {statuses.map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => onStatus(s)}>
            {s === 'all' ? 'All' : SAY[s]}
          </button>
        ))}
      </div>

      <Paper flush title="Invoices">
        {loading ? (
          <div style={{ padding: '0 16px 16px' }}><div className="nk-skel" style={{ height: 150 }} /></div>
        ) : rows.length === 0 ? (
          <p className="nk-empty">No invoices here.</p>
        ) : (
          rows.map((inv) => (
            <div key={inv.id} className="nkm-inv">
              <button type="button" onClick={() => onView(inv)}>
                <span className="nkm-grow">
                  <b>{inv.invoice_number || `#${inv.id}`}</b>
                  <small>
                    {inv.period || 'No period'}
                    {inv.due_date ? ` · due ${fmtDate(inv.due_date)}` : ''}
                  </small>
                </span>
                <span style={{ textAlign: 'right' }}>
                  <span className="nk-code" style={{ fontSize: 22, display: 'block' }}>{formatMoney(inv.amount, currencyOf(inv))}</span>
                  <Tag tone={TONE[inv.status]}>{SAY[inv.status]}</Tag>
                </span>
              </button>
              <Link href={`/billing/invoice/${inv.id}/print`} className="nkm-btn sm" style={{ margin: '0 12px 0 8px' }} title="Open the invoice and save it as a PDF">
                <Download className="h-4 w-4" /> PDF
              </Link>
            </div>
          ))
        )}
        {pages > 1 && (
          <div className="nkm-row nkm-between nkm-wrap" style={{ padding: '12px 16px', boxShadow: 'inset 0 1px 0 var(--nf-line)' }}>
            <span className="nk-muted nk-sm">
              Page {page} of {pages} · {total} invoices
            </span>
            <span className="nkm-tools">
              <button type="button" className="nkm-btn sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Back</button>
              <button type="button" className="nkm-btn sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
            </span>
          </div>
        )}
      </Paper>
    </>
  );
}
