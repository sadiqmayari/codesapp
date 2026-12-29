import type { PayfastSummary } from '@/lib/payfast';
import { fmtDate } from '@/lib/utils';

/** Payouts PayFast's summary file listed twice (the extra copy is not counted). */
export function PayfastRepeatedPayouts({
  rows,
  money,
}: {
  rows: PayfastSummary['repeatedPayouts'];
  money: (v: number | null | undefined) => string;
}) {
  if (!rows?.length) return null;
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2 text-xs leading-relaxed text-amber-800">
      <p className="font-medium">
        PayFast listed {rows.length === 1 ? 'a payout' : `${rows.length} payouts`} twice in the summary file
      </p>
      <p className="mt-0.5">
        The payments are in the transaction file only once, so the extra copy is not counted. Check
        your bank: if the money arrived twice, PayFast may take it back.
      </p>
      <ul className="mt-1 space-y-0.5 break-words text-amber-900">
        {rows.map((r, i) => (
          <li key={i}>
            {r.settlementDate ? fmtDate(r.settlementDate) : '?'} · {r.bank} · {r.count}{' '}
            {r.count === 1 ? 'payment' : 'payments'} · {money(r.gross)}
            {r.net != null && <> · net {money(r.net)}</>}
          </li>
        ))}
      </ul>
    </div>
  );
}
