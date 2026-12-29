'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/utils';
import {
  applyPayfastSettlement,
  getPayfastSettlement,
  payfastStatementPdf,
  type PayfastPreview,
} from '@/lib/payfast';
import { PayfastUnmatchedMatcher } from '@/components/orders/payfast-unmatched-matcher';
import { PayfastRepeatedPayouts } from '@/components/orders/payfast-repeated-payouts';

/**
 * The on-screen consolidated PayFast statement: grand totals, then each payout
 * settlement as its own section (its orders + subtotal). Drills grand → settlement
 * → order, all tying back to what PayFast deposited.
 */
export function PayfastStatementViewModal({
  id,
  onClose,
  onApplied,
}: {
  id: number;
  onClose: () => void;
  /** Called after this statement is applied (parent should refresh its list). */
  onApplied?: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<PayfastPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    getPayfastSettlement(id)
      .then(setData)
      .catch((e) => toast.error(e instanceof ApiError ? e.userMessage : 'Could not load the statement'));
  }, [id, toast]);

  // Apply a still-parsed statement after re-checking it here.
  const apply = async () => {
    if (!data) return;
    setApplying(true);
    try {
      await applyPayfastSettlement(id);
      toast.success(`Reconciling ${data.summary?.matchedTxns ?? ''} matched order(s)…`);
      onApplied?.();
      onClose();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not apply the settlement');
      setApplying(false);
    }
  };

  const cur = data?.currency ?? 'PKR';
  const money = (v: number | null | undefined) =>
    v == null ? '—' : `${cur} ${Math.round(v).toLocaleString()}`;

  const download = async () => {
    setBusy(true);
    try {
      const { url } = await payfastStatementPdf(id);
      window.open(url, '_blank', 'noreferrer');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not build the PDF');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title="PayFast settlement statement" onClose={onClose}>
      {!data ? (
        <div className="flex items-center justify-center py-16 text-gray-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-gray-800">Merchant {data.merchantId ?? '—'}</p>
            <p className="text-xs text-gray-500">
              {data.periodStart ? fmtDate(data.periodStart) : '?'} → {data.periodEnd ? fmtDate(data.periodEnd) : '?'}
            </p>
          </div>

          {/* Grand totals */}
          <div
            className={`grid grid-cols-2 gap-2 ${
              (data.summary.grandAdjustments ?? 0) > 0 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'
            }`}
          >
            {[
              ['Gross collected', money(data.gross), 'text-gray-800'],
              ['Fee (MDR+GST)', `- ${money(data.summary.grandFees)}`, 'text-red-700'],
              ['Tax (WHT+ST)', `- ${money(data.summary.grandWhtSt)}`, 'text-red-700'],
              ...((data.summary.grandAdjustments ?? 0) > 0
                ? [['Refunds / adj.', `- ${money(data.summary.grandAdjustments ?? 0)}`, 'text-red-700']]
                : []),
              ['Net received', money(data.received), 'text-green-700'],
            ].map(([label, val, col]) => (
              <div key={label} className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
                <p className="text-xs text-gray-500">{label}</p>
                <p className={`text-sm font-semibold ${col}`}>{val}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-500">
            {data.matchedTxns.toLocaleString()} of {data.totalTxns.toLocaleString()} transactions
            matched · {data.batches.length} settlements
          </p>

          {/* Per-settlement sections */}
          <div className="max-h-[52vh] space-y-3 overflow-y-auto pr-1">
            {data.batches.map((b, i) => {
              const bHasInv = [...b.txns, ...(b.refunds ?? [])].some((t) => !!t.courierInvoiceNumber);
              const refundSum = (b.refunds ?? []).reduce((s2, r) => s2 + r.merchantAmount, 0);
              const otherAdj = Math.round(((b.adjustments ?? 0) - refundSum) * 100) / 100;
              return (
              <details key={i} className="rounded-lg border border-gray-200" open={data.batches.length <= 3}>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 bg-gray-50 px-3 py-2 text-xs">
                  <span className="font-semibold text-gray-800">
                    {b.settlementDate ?? '—'} · {b.bank} · {b.count} orders
                    {b.summaryMatched === false && (
                      <span
                        title="Couldn't be matched to a payout in the PayFast summary file — check this lot against the bank"
                        className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold uppercase text-amber-700"
                      >
                        not matched
                      </span>
                    )}
                  </span>
                  <span className="font-semibold text-green-700">
                    {money(b.gross)} → {money(b.received)}
                  </span>
                </summary>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-gray-100 text-left text-gray-500">
                        <th className="px-3 py-1.5">Order</th>
                        {bHasInv && <th className="px-2 py-1.5">Invoice</th>}
                        <th className="px-2 py-1.5">Method</th>
                        <th className="px-2 py-1.5 text-right">Amount</th>
                        <th className="px-2 py-1.5 text-right">Fees &amp; taxes</th>
                        <th className="px-3 py-1.5 text-right">Received</th>
                      </tr>
                    </thead>
                    <tbody>
                      {b.txns.map((t, j) => (
                        <tr key={j} className="border-b border-gray-50 last:border-0">
                          <td className="px-3 py-1.5 font-medium text-gray-800">
                            {t.orderName ?? <span className="text-red-600">unmatched</span>}
                            {t.alreadyReconciled && (
                              <span
                                title="Already reconciled by an earlier statement — not double-counted"
                                className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold uppercase text-amber-700"
                              >
                                dup
                              </span>
                            )}
                          </td>
                          {bHasInv && (
                            <td className="px-2 py-1.5 text-gray-500">{t.courierInvoiceNumber || '—'}</td>
                          )}
                          <td className="px-2 py-1.5 text-gray-500">{t.issuer}</td>
                          <td className="px-2 py-1.5 text-right">{money(t.amount)}</td>
                          <td className="px-2 py-1.5 text-right text-gray-500">{money(t.fee + (t.actualWht ?? 0))}</td>
                          <td className="px-3 py-1.5 text-right text-gray-700">{money(t.merchantAmount - (t.actualWht ?? 0))}</td>
                        </tr>
                      ))}
                      {(b.refunds ?? []).map((r, j) => (
                        <tr key={`r${j}`} className="border-b border-red-50 bg-red-50/60 text-red-700">
                          <td className="px-3 py-1.5 font-medium">Refund {r.orderName ?? ''}</td>
                          {bHasInv && <td className="px-2 py-1.5">{r.courierInvoiceNumber || '—'}</td>}
                          <td className="px-2 py-1.5">{r.issuer}</td>
                          <td className="px-2 py-1.5 text-right">- {money(r.amount)}</td>
                          <td className="px-2 py-1.5" />
                          <td className="px-3 py-1.5 text-right">- {money(r.merchantAmount)}</td>
                        </tr>
                      ))}
                      {Math.abs(otherAdj) >= 0.01 && (
                        <tr className="border-b border-red-50 bg-red-50/60 text-red-700">
                          <td className="px-3 py-1.5 font-medium">PayFast adjustment</td>
                          {bHasInv && <td className="px-2 py-1.5" />}
                          <td className="px-2 py-1.5" />
                          <td className="px-2 py-1.5" />
                          <td className="px-2 py-1.5" />
                          <td className="px-3 py-1.5 text-right">- {money(otherAdj)}</td>
                        </tr>
                      )}
                      <tr className="bg-gray-50 font-semibold">
                        <td className="px-3 py-1.5 text-gray-800">Subtotal</td>
                        {bHasInv && <td className="px-2 py-1.5" />}
                        <td className="px-2 py-1.5 text-gray-500">{b.count}</td>
                        <td className="px-2 py-1.5 text-right">{money(b.gross)}</td>
                        <td className="px-2 py-1.5 text-right text-red-700">{money(b.gross - b.received)}</td>
                        <td className="px-3 py-1.5 text-right text-green-700">{money(b.received)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </details>
              );
            })}
          </div>

          <PayfastRepeatedPayouts rows={data.summary?.repeatedPayouts} money={money} />

          {(data.summary?.unmatchedSamples?.length ?? 0) > 0 && (
            <details className="rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 text-xs" open>
              <summary className="cursor-pointer font-medium text-amber-800">
                {data.summary.unmatchedTxns} not matched to an order
              </summary>
              <p className="mt-1 text-xs text-amber-700">
                Usually a retried payment (settled under a different id than the one on the order).
                Enter the order number to link it — the order is stamped
                {data.status === 'applied' ? ' reconciled now' : ' when you apply'}.
              </p>
              <PayfastUnmatchedMatcher
                settlementId={id}
                samples={data.summary.unmatchedSamples}
                money={money}
                onChanged={() => getPayfastSettlement(id).then(setData)}
              />
            </details>
          )}

          {(data.summary?.alreadyReconciledTxns ?? 0) > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2 text-xs leading-relaxed text-amber-800">
              <b>{data.summary.alreadyReconciledTxns}</b> order(s) here (marked <b>DUP</b>) were
              already reconciled by an earlier statement — they&apos;re not double-counted, just
              overlapping this file.
            </p>
          )}

          {(data.status === 'parsed' || data.status === 'failed') && (
            <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-700">
              This statement is <b>not applied yet</b>. Re-check the settlements above, then Apply
              to mark the {data.summary?.matchedTxns ?? 0} matched order(s) gateway-reconciled.
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
              Close
            </button>
            <button
              onClick={download}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-lg bg-gray-800 px-4 py-2 text-sm font-medium text-white hover:bg-gray-900 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Download PDF
            </button>
            {(data.status === 'parsed' || data.status === 'failed') && (
              <button
                onClick={apply}
                disabled={applying}
                className="flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
              >
                {applying ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Apply &amp; reconcile {data.summary?.matchedTxns ?? 0}
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
