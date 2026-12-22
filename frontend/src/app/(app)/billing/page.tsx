'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { apiFetch, apiFetchEnvelope, ApiError } from '@/lib/api';
import { useToast } from '@/components/toast';
import { Modal } from '@/components/ui/modal';
import { cn, fmtDateTime } from '@/lib/utils';
import { formatMoney, perPeriod } from '@/lib/money';
import { useDesign } from '@/lib/design';
import { PlanNew } from '@/components/new/money/plan-new';
import type {
  Invoice,
  InvoiceStatus,
  BillingSubscription,
} from '@/lib/crm-types';

const STATUSES: Array<'all' | InvoiceStatus> = [
  'all',
  'pending',
  'paid',
  'overdue',
  'cancelled',
];

const STATUS_STYLE: Record<InvoiceStatus, string> = {
  paid: 'bg-green-100 text-green-700',
  pending: 'bg-yellow-100 text-yellow-700',
  overdue: 'bg-red-100 text-red-700',
  cancelled: 'bg-gray-100 text-gray-500',
};

const LIMIT = 20;

/** An invoice's own currency (snapshotted at invoice time), else the plan's. */
function invoiceCurrency(inv: Invoice, fallback?: string): string {
  const c = (inv.plan_snapshot as { currency?: string } | null | undefined)?.currency;
  return c || fallback || 'PKR';
}

export default function BillingPage() {
  const toast = useToast();
  const isNew = useDesign() === 'new';
  const [sub, setSub] = useState<BillingSubscription | null>(null);
  const [rows, setRows] = useState<Invoice[]>([]);
  const [status, setStatus] = useState<'all' | InvoiceStatus>('all');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Invoice | null>(null);

  const loadSub = useCallback(async () => {
    try {
      setSub(await apiFetch<BillingSubscription>('/billing/subscription'));
    } catch (e) {
      toast.error(
        e instanceof ApiError ? e.userMessage : 'Failed to load subscription',
      );
    }
  }, [toast]);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const env = await apiFetchEnvelope<Invoice[]>('/billing/invoices', {
        params: {
          status: status === 'all' ? undefined : status,
          page,
          limit: LIMIT,
        },
      });
      setRows(env.data);
      setTotal((env.meta?.total as number) ?? env.data.length);
    } catch (e) {
      toast.error(
        e instanceof ApiError ? e.userMessage : 'Failed to load invoices',
      );
    } finally {
      setLoading(false);
    }
  }, [status, page, toast]);

  useEffect(() => {
    loadSub();
  }, [loadSub]);
  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const pages = Math.max(1, Math.ceil(total / LIMIT));

  return (
    <div className={isNew ? 'nk-page' : 'p-4 sm:p-6 max-w-6xl mx-auto'}>
      {isNew ? (
        <PlanNew
          sub={sub}
          planChange={<PlanChangePanel currentPlan={sub?.plan ?? null} currentPlanId={sub?.planId ?? null} />}
          rows={rows}
          loading={loading}
          status={status}
          statuses={STATUSES}
          onStatus={(s) => {
            setStatus(s);
            setPage(1);
          }}
          page={page}
          pages={pages}
          total={total}
          onPage={setPage}
          onView={setDetail}
          currencyOf={(inv) => invoiceCurrency(inv, sub?.currency)}
        />
      ) : (
        <>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Billing</h1>

      {/* Plan + usage */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 mb-6">
        {sub ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <p className="text-sm text-gray-500">Current plan</p>
              <p className="text-2xl font-bold text-gray-900 capitalize mt-1">
                {sub.plan}
              </p>
              <p className="text-sm text-gray-500 mt-1">
                {formatMoney(sub.monthlyPrice, sub.currency)} {perPeriod(sub.billingPeriod)}
              </p>
            </div>
            <div className="md:col-span-2 grid grid-cols-2 gap-4">
              <Stat
                label="Contacts"
                value={sub.usage.contactsStored}
                limit={sub.limits.contactLimit}
              />
              <Stat
                label="Templates"
                value={sub.usage.templatesUsed}
                limit={sub.limits.templateLimit}
              />
              <Stat
                label="Messages sent"
                value={sub.usage.messagesSent}
                limit={null}
              />
              <Stat
                label="Webhook calls"
                value={sub.usage.webhookCalls}
                limit={null}
              />
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-400">Loading subscription…</p>
        )}
        <PlanChangePanel currentPlan={sub?.plan ?? null} currentPlanId={sub?.planId ?? null} />
      </div>

      {/* AI usage accruing this cycle (post-paid → next invoice) */}
      {sub?.aiUsage && (
        <div className="bg-violet-50 border border-violet-200 rounded-xl p-5 mb-6 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-violet-900">
              AI usage this billing cycle
            </p>
            <p className="text-xs text-violet-700 mt-0.5">
              Metered in US dollars; converted to your plan currency on your next invoice
              {sub.aiUsage.nextInvoiceDate
                ? ` (≈ ${new Date(
                    sub.aiUsage.nextInvoiceDate,
                  ).toLocaleDateString()})`
                : ''}
              .
            </p>
          </div>
          <p className="text-2xl font-bold text-violet-700 shrink-0">
            {formatMoney(sub.aiUsage.billedCents / 100, 'USD')}
          </p>
        </div>
      )}

      {/* Invoices */}
      <div className="flex gap-1 flex-wrap mb-3">
        {STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
            className={cn(
              'px-3 py-1 text-xs rounded-full capitalize',
              status === s
                ? 'bg-green-600 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200',
            )}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-500">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Due</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center">
                    <div className="inline-block w-6 h-6 border-2 border-green-500 border-t-transparent rounded-full animate-spin" />
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-gray-400"
                  >
                    No invoices.
                  </td>
                </tr>
              ) : (
                rows.map((inv) => (
                  <tr
                    key={inv.id}
                    className="border-t border-gray-100 hover:bg-gray-50"
                  >
                    <td className="px-4 py-3 font-medium text-gray-800">
                      {inv.invoice_number || `#${inv.id}`}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {inv.period || '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatMoney(inv.amount, invoiceCurrency(inv, sub?.currency))}</td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'text-xs px-2 py-0.5 rounded-full capitalize',
                          STATUS_STYLE[inv.status],
                        )}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {inv.due_date ? fmtDateTime(inv.due_date) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right space-x-3">
                      <button
                        onClick={() => setDetail(inv)}
                        className="text-green-600 hover:underline text-xs"
                      >
                        View
                      </button>
                      <Link
                        href={`/billing/invoice/${inv.id}/print`}
                        className="text-gray-500 hover:text-gray-800 text-xs inline-flex items-center gap-1"
                        title="Open the invoice page and download as PDF"
                      >
                        <Download size={12} /> PDF
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 text-sm">
            <span className="text-gray-500">
              Page {page} of {pages} · {total} total
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 rounded border border-gray-300 disabled:opacity-40"
              >
                Prev
              </button>
              <button
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded border border-gray-300 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
        </>
      )}

      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={`Invoice ${detail?.invoice_number || `#${detail?.id ?? ''}`}`}
      >
        {detail && (
          <div className="space-y-3 text-sm">
            <Row k="Amount" v={formatMoney(detail.amount, invoiceCurrency(detail, sub?.currency))} />
            {(() => {
              const snap = (detail.plan_snapshot ?? {}) as {
                setup_fee?: string;
                currency?: string;
                ai_usage?: { billed_cents?: number; amount?: string; currency?: string } | null;
              };
              const cur = invoiceCurrency(detail, sub?.currency);
              const ai = snap.ai_usage;
              return (
                <>
                  {snap.setup_fee && <Row k="— incl. setup fee" v={formatMoney(snap.setup_fee, cur)} />}
                  {ai?.billed_cents ? (
                    <Row
                      k="— incl. AI usage"
                      v={ai.amount ? formatMoney(ai.amount, ai.currency ?? cur) : formatMoney(ai.billed_cents / 100, 'USD')}
                    />
                  ) : null}
                </>
              );
            })()}
            <Row k="Status" v={detail.status} />
            <Row k="Period" v={detail.period || '—'} />
            <Row
              k="Due date"
              v={detail.due_date ? fmtDateTime(detail.due_date) : '—'}
            />
            <Row
              k="Paid at"
              v={detail.paid_at ? fmtDateTime(detail.paid_at) : 'Unpaid'}
            />
            <Row
              k="Created"
              v={detail.created_at ? fmtDateTime(detail.created_at) : '—'}
            />
            {detail.description && (
              <div>
                <p className="text-gray-500 mb-1">Description</p>
                <p className="text-gray-800 whitespace-pre-wrap">
                  {detail.description}
                </p>
              </div>
            )}
            <div className="pt-3 border-t border-gray-100 flex justify-end">
              <Link
                href={`/billing/invoice/${detail.id}/print`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white text-sm font-medium px-3 py-2"
              >
                <Download size={14} /> Download PDF
              </Link>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Stat({
  label,
  value,
  limit,
}: {
  label: string;
  value: number;
  limit: number | null;
}) {
  const pct =
    limit == null || limit <= 0
      ? null
      : Math.min(100, Math.round((value / limit) * 100));
  return (
    <div>
      <div className="flex justify-between text-sm mb-1">
        <span className="text-gray-600">{label}</span>
        <span className="text-gray-500">
          {value.toLocaleString()}
          {limit != null ? ` / ${limit.toLocaleString()}` : ''}
        </span>
      </div>
      {pct != null && (
        <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
          <div
            className={cn(
              'h-full',
              pct > 80
                ? 'bg-red-500'
                : pct >= 60
                  ? 'bg-yellow-500'
                  : 'bg-green-500',
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between border-b border-gray-100 pb-2">
      <span className="text-gray-500">{k}</span>
      <span className="text-gray-800 capitalize">{v}</span>
    </div>
  );
}

interface PublicPlan {
  id: number;
  plan_name: string;
  tagline?: string | null;
  currency: string;
  billing_period: string;
  monthly_price: number;
}
interface PlanRequest {
  id: number;
  status: string;
  requestedPlanName: string | null;
  note: string | null;
  resolution_note?: string | null;
  resolved_at?: string | null;
  created_at: string;
}

/** Tenant-initiated plan-change request (no payment gateway — super-admin reviews). */
function PlanChangePanel({ currentPlan, currentPlanId }: { currentPlan: string | null; currentPlanId: number | null }) {
  const toast = useToast();
  const [req, setReq] = useState<PlanRequest | null>(null);
  const [open, setOpen] = useState(false);
  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [planId, setPlanId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [plansLoaded, setPlansLoaded] = useState(false);

  const loadReq = useCallback(() => {
    apiFetch<{ request: PlanRequest | null }>('/billing/plan-request')
      .then((r) => setReq(r.request))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    loadReq();
  }, [loadReq]);

  const openModal = () => {
    setOpen(true);
    if (!plans.length) {
      apiFetch<PublicPlan[]>('/public/pricing')
        .then((p) => setPlans(Array.isArray(p) ? p.filter((x) => x.id !== currentPlanId) : []))
        .catch(() => undefined)
        .finally(() => setPlansLoaded(true));
    }
  };

  const submit = async () => {
    setSaving(true);
    try {
      await apiFetch('/billing/plan-request', {
        method: 'POST',
        body: {
          requestedSubscriptionId: planId ?? undefined,
          note: note.trim() || undefined,
        },
      });
      setOpen(false);
      setNote('');
      setPlanId(null);
      loadReq();
      toast.success('Request sent — our team will review it.');
    } catch (e) {
      toast.error(
        e instanceof ApiError ? e.userMessage : 'Could not send request',
      );
    } finally {
      setSaving(false);
    }
  };

  const pending = req?.status === 'pending';

  const cancel = async () => {
    setSaving(true);
    try {
      const r = await apiFetch<{ request: PlanRequest | null }>('/billing/plan-request', { method: 'DELETE' });
      setReq(r.request);
      toast.success('Request withdrawn');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not withdraw the request');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-5 pt-5 border-t border-gray-100 flex items-center justify-between gap-3 flex-wrap">
      {pending ? (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex flex-wrap items-center gap-2">
          <span>
            Plan-change request pending review
            {req?.requestedPlanName ? ` → ${req.requestedPlanName}` : ''}.
          </span>
          <button onClick={cancel} disabled={saving} className="underline font-medium disabled:opacity-50">
            Withdraw
          </button>
        </p>
      ) : req && (req.status === 'approved' || req.status === 'rejected') && req.resolution_note ? (
        <p className="text-sm text-gray-600">
          Your last request was <b>{req.status}</b>: {req.resolution_note}
        </p>
      ) : (
        <p className="text-sm text-gray-500">
          Need more capacity or a different plan?
        </p>
      )}
      {!pending && (
        <button
          onClick={openModal}
          className="text-sm bg-gray-900 text-white rounded-lg px-3 py-1.5 hover:bg-black"
        >
          Request plan change
        </button>
      )}

      {open && (
        <Modal open onClose={() => setOpen(false)} title="Request a plan change">
          <div className="p-5 space-y-4">
            <p className="text-sm text-gray-600">
              You&apos;re on{' '}
              <span className="font-medium capitalize">
                {currentPlan ?? 'your current plan'}
              </span>
              . Pick the plan you want — our team reviews and switches it for you
              (no online payment).
            </p>
            <div className="space-y-2">
              {!plansLoaded ? (
                <p className="text-sm text-gray-400">Loading plans…</p>
              ) : plans.length === 0 ? (
                <p className="text-sm text-gray-500">No other plans are listed right now. Leave a note and our team will get back to you.</p>
              ) : (
                plans.map((p) => (
                  <label
                    key={p.id}
                    className={cn(
                      'flex items-center justify-between gap-3 border rounded-lg px-3 py-2 cursor-pointer',
                      planId === p.id
                        ? 'border-green-500 ring-1 ring-green-500'
                        : 'border-gray-200',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="plan"
                        checked={planId === p.id}
                        onChange={() => setPlanId(p.id)}
                      />
                      <span className="text-sm font-medium capitalize">
                        {p.plan_name}
                      </span>
                    </span>
                    <span className="text-sm text-gray-500 whitespace-nowrap">
                      {formatMoney(p.monthly_price, p.currency)} {perPeriod(p.billing_period)}
                    </span>
                  </label>
                ))
              )}
            </div>
            {plans.length > 0 && (
              <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                <input type="radio" name="plan" checked={planId === null} onChange={() => setPlanId(null)} />
                Not sure — I&apos;d like to talk it through
              </label>
            )}
            <div>
              <label className="text-xs text-gray-500">Note (optional)</label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="Anything we should know?"
                className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setOpen(false)}
                className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900"
              >
                Cancel
              </button>
              <button
                onClick={submit}
                disabled={saving}
                className="px-3 py-1.5 text-sm bg-green-600 text-white rounded-lg disabled:opacity-50"
              >
                {saving ? 'Sending…' : 'Send request'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
