'use client';

import type { MessageCost } from '@/lib/crm-types';
import { formatMoney } from '@/lib/money';
import { fmtDate } from '@/lib/utils';

const LABEL: Record<MessageCost['byCategory'][number]['category'], string> = {
  marketing: 'Marketing',
  utility: 'Utility (order updates)',
  service: 'Replies (service)',
  authentication: 'Authentication',
  other: 'Other',
};

function usd(v: number): string {
  return `$${v < 1 ? v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '') : v.toFixed(2)}`;
}

/**
 * WhatsApp message cost for the period: what Meta reported as charged / free
 * per message (status webhook), priced with the platform rate card. Replaces
 * the old flat "$0.005 per conversation" placeholder.
 */
export function MessageCostCard({ cost }: { cost: MessageCost }) {
  const tracked = cost.charged + cost.free;
  const main = cost.local ? formatMoney(cost.local.cost, cost.local.currency) : usd(cost.costUsd);
  const since = fmtDate(cost.trackedSince);

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h3 className="mb-1 text-sm font-semibold text-gray-700">WhatsApp message cost (estimate)</h3>
      <p className="mb-4 text-xs text-gray-500">What Meta charged for the messages you sent in this period.</p>

      {tracked === 0 ? (
        <p className="text-sm text-gray-600">
          No priced messages yet in this period. Meta reports free or charged on each delivered message; tracking started{' '}
          {since}.
        </p>
      ) : (
        <>
          <p className="text-3xl font-bold tabular-nums text-gray-900">{main}</p>
          <p className="mt-1 text-sm text-gray-500 tabular-nums">
            {cost.local && <>{usd(cost.costUsd)} · </>}
            {cost.charged.toLocaleString()} charged · {cost.free.toLocaleString()} free
          </p>

          <table className="mt-4 w-full text-sm" data-keep-table>
            <thead>
              <tr className="text-left text-xs text-gray-500">
                <th className="pb-1 font-medium">Type</th>
                <th className="pb-1 text-right font-medium">Charged</th>
                <th className="pb-1 text-right font-medium">Free</th>
                <th className="pb-1 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {cost.byCategory.map((c) => (
                <tr key={c.category}>
                  <td className="py-1.5 text-gray-700">
                    {LABEL[c.category]}
                    {c.rate > 0 && <span className="ml-1 text-xs text-gray-400">{usd(c.rate)} each</span>}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{c.charged.toLocaleString()}</td>
                  <td className="py-1.5 text-right tabular-nums">{c.free.toLocaleString()}</td>
                  <td className="py-1.5 text-right tabular-nums">{usd(c.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {(cost.freeAllowance > 0 || cost.freeAdWindow > 0) && (
            <p className="mt-3 text-xs text-gray-500">
              Free:{' '}
              {[
                cost.freeAllowance > 0 && `${cost.freeAllowance.toLocaleString()} within Meta's free 1,000 replies a month`,
                cost.freeAdWindow > 0 && `${cost.freeAdWindow.toLocaleString()} in the free window of chats from ads`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </>
      )}

      {cost.untracked > 0 && (
        <p className="mt-2 text-xs text-amber-700">
          {cost.untracked.toLocaleString()} messages in this period are not counted: they were sent before tracking
          started ({since}) or Meta hasn&apos;t reported them yet.
        </p>
      )}
      <p className="mt-2 text-xs text-gray-400">
        Estimate: Meta&apos;s report per message × the rate card{cost.local ? ` (converted at ${cost.local.rate.toFixed(2)} ${cost.local.currency}/USD)` : ''}. Meta&apos;s invoice is the final amount.
      </p>
    </div>
  );
}
