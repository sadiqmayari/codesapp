'use client';

/**
 * Purchase orders, new design: each order is a card with its path
 * (Draft, Asked, Partly here, All here). Data and filters stay in the page.
 */
import Link from 'next/link';
import { fmtDate } from '@/lib/utils';
import { PO_STATUS_META, type PoSummary } from '@/lib/inventory-ops';
import { money } from '@/components/inventory/shared';
import { Path, PO_STEPS, poAt, Word } from './stock-parts';

export function PoCards({ rows, empty }: { rows: PoSummary[] | null; empty: React.ReactNode }) {
  if (!Array.isArray(rows)) {
    return (
      <div className="nk-stack">
        <div className="nk-skel" style={{ height: 120 }} />
        <div className="nk-skel" style={{ height: 120 }} />
      </div>
    );
  }
  if (rows.length === 0) return <>{empty}</>;
  return (
    <ul className="nkx-cards">
      {rows.map((p) => {
        const dead = p.status === 'cancelled' || p.status === 'closed';
        const left = Math.max(0, p.units - p.received);
        return (
          <li key={p.id}>
            <Link href={`/inventory/purchase-orders/${p.id}`} className="nk-card nkx-po">
              <div className="nkx-po-h">
                <b className="nk-code">{p.number}</b>
                <span className="nkx-po-sup">{p.supplier ?? 'No supplier'}</span>
                <b className="nk-code nkx-po-m">{money(p.total)}</b>
              </div>
              {dead ? (
                <Word>{PO_STATUS_META[p.status].label}</Word>
              ) : (
                <Path steps={PO_STEPS} at={poAt(p.status).at} late={!!p.late} done={p.status === 'received'} />
              )}
              <p className="nk-muted nk-sm">
                {p.received} of {p.units} pieces here
                {left > 0 && !dead ? `, ${left} to come` : ''}. To {p.location}
                {p.expectedAt ? `, due ${fmtDate(p.expectedAt)}` : ''}.
                {p.late ? ' ' : ''}
                {p.late && <Word tone="stop">Late</Word>}
                {p.autoDrafted && p.status === 'draft' ? ' Drafted by the planner.' : ''}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
