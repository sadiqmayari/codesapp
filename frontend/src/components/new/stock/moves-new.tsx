'use client';

/**
 * Between places (transfers) and Suppliers, new design: cards instead of a
 * table. The pages keep their data, dialogs and sheets.
 */
import Link from 'next/link';
import { fmtDateTime } from '@/lib/utils';
import type { Supplier, TransferSummary } from '@/lib/inventory-ops';
import { money } from '@/components/inventory/shared';
import { Word } from './stock-parts';

const T_WORD: Record<TransferSummary['status'], { label: string; tone?: 'wait' | 'move' | 'go' | 'stop' }> = {
  draft: { label: 'Not sent yet', tone: 'wait' },
  in_transit: { label: 'On the way', tone: 'move' },
  received: { label: 'Arrived', tone: 'go' },
  cancelled: { label: 'Cancelled' },
};

const skel = (
  <div className="nk-stack">
    <div className="nk-skel" style={{ height: 120 }} />
    <div className="nk-skel" style={{ height: 120 }} />
  </div>
);

export function TransferCards({
  rows,
  empty,
  onAct,
}: {
  rows: TransferSummary[] | null;
  empty: React.ReactNode;
  onAct: (t: TransferSummary, action: 'send' | 'receive' | 'cancel') => void;
}) {
  if (!Array.isArray(rows)) return skel;
  if (rows.length === 0) return <>{empty}</>;
  return (
    <ul className="nkx-cards">
      {rows.map((t) => {
        const at = t.status === 'received' ? 2 : t.status === 'in_transit' ? 1 : 0;
        return (
          <li key={t.id} className="nk-card nkx-po">
            <div className="nkx-po-h">
              <b className="nk-code">{t.number}</b>
              <span className="nkx-po-sup">
                {t.units} {t.units === 1 ? 'piece' : 'pieces'}, {t.lines} {t.lines === 1 ? 'product' : 'products'}
              </span>
              <Word tone={T_WORD[t.status].tone}>{T_WORD[t.status].label}</Word>
            </div>
            <div className="nkx-two-place" data-at={t.status === 'cancelled' ? 'x' : at}>
              <span>
                <i />
                {t.from}
              </span>
              <em aria-hidden="true" />
              <span>
                <i />
                {t.to}
              </span>
            </div>
            <p className="nk-muted nk-sm">
              {t.status === 'received' && t.receivedAt
                ? `Arrived ${fmtDateTime(t.receivedAt)}`
                : t.status === 'in_transit' && t.sentAt
                  ? `Left ${fmtDateTime(t.sentAt)}`
                  : `Made ${fmtDateTime(t.createdAt)}`}
              {t.note ? `. ${t.note}` : ''}
            </p>
            {(t.status === 'draft' || t.status === 'in_transit') && (
              <div className="nkx-row-acts">
                {t.status === 'draft' && (
                  <button type="button" className="nkx-btn ink" onClick={() => onAct(t, 'send')}>
                    It left, send
                  </button>
                )}
                {t.status === 'in_transit' && (
                  <button type="button" className="nkx-btn ink" onClick={() => onAct(t, 'receive')}>
                    It arrived
                  </button>
                )}
                <button type="button" className="nkx-btn" onClick={() => onAct(t, 'cancel')}>
                  Cancel
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function SupplierCards({ rows, empty, onOpen }: { rows: Supplier[] | null; empty: React.ReactNode; onOpen: (s: Supplier) => void }) {
  if (!Array.isArray(rows)) return skel;
  if (rows.length === 0) return <>{empty}</>;
  return (
    <ul className="nkx-cards">
      {rows.map((s) => (
        <li key={s.id} className="nk-card nkx-po">
          <div className="nkx-po-h">
            <span className="nkx-po-sup nkx-big">{s.name}</span>
            {s.balance > 0 && (
              <span className="nkx-owe">
                You owe <b className="nk-code">{money(s.balance)}</b>
              </span>
            )}
          </div>
          <p className="nk-muted nk-sm">
            {[s.contactName, s.phone].filter(Boolean).join(' · ') || 'No contact saved'}
          </p>
          <p className="nk-sm">
            {s.items} {s.items === 1 ? 'product' : 'products'}
            {s.leadTimeDays != null ? `, delivers in ${s.leadTimeDays} days` : ', delivery time not set'}
            {s.openOrders > 0 ? `, ${s.openOrders} open ${s.openOrders === 1 ? 'order' : 'orders'}` : ''}
          </p>
          <div className="nkx-row-acts">
            <Link href={`/inventory/purchase-orders/new?supplier=${s.id}`} className="nkx-btn ink">
              New order
            </Link>
            <button type="button" className="nkx-btn" onClick={() => onOpen(s)}>
              Edit
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
