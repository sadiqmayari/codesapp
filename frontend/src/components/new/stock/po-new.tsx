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
import { Stepper } from './count-new';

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

type PoLine = { itemId: number; title: string; sku: string | null; currentCost: number | null; ordered: number; received: number; unitCost: number };

/** Receive a delivery, new design: one card per product with a stepper for what arrived now. */
export function PoReceiveLines({
  lines,
  open,
  canManage,
  recv,
  onQty,
  flashId,
  expiry,
  lot,
  onExpiry,
  onLot,
}: {
  lines: PoLine[];
  open: boolean;
  canManage: boolean;
  recv: Record<number, string>;
  onQty: (itemId: number, n: number) => void;
  flashId: number | null;
  expiry: Record<number, string>;
  lot: Record<number, string>;
  onExpiry: (itemId: number, v: string) => void;
  onLot: (itemId: number, v: string) => void;
}) {
  return (
    <ul className="nkx-lines nkx-pad">
      {lines.map((l) => {
        const now = Number(recv[l.itemId] || 0);
        const left = Math.max(0, l.ordered - l.received);
        const over = now > left;
        return (
          <li key={l.itemId} className="nk-card" data-on={flashId === l.itemId ? '' : undefined}>
            <div className="nkx-line-h">
              <span>
                <b>{l.title}</b>
                <small>
                  {l.sku ? `${l.sku} · ` : ''}
                  {l.received} of {l.ordered} here{left > 0 ? `, ${left} to come` : ''}
                  {canManage ? ` · ${money(l.unitCost)} each` : ''}
                </small>
              </span>
              {open ? (
                <Stepper value={now} onChange={(n) => onQty(l.itemId, n)} label={`Arrived now for ${l.title}`} />
              ) : (
                <b className="nk-code nkx-num">{l.received}</b>
              )}
            </div>
            {open && left > 0 && now !== left && (
              <button type="button" className="nkx-btn" onClick={() => onQty(l.itemId, left)}>
                All {left} came
              </button>
            )}
            {over && <Word tone="wait">More than ordered</Word>}
            {open && now > 0 && (
              <div className="nkx-line-f">
                <label>
                  Use by (optional)
                  <input type="date" value={expiry[l.itemId] ?? ''} onChange={(e) => onExpiry(l.itemId, e.target.value)} />
                </label>
                <label>
                  Lot (optional)
                  <input maxLength={64} value={lot[l.itemId] ?? ''} onChange={(e) => onLot(l.itemId, e.target.value)} />
                </label>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export interface PoDraftLine {
  itemId: number;
  title: string;
  sku: string | null;
  qty: string;
  cost: string;
  note?: string;
}

/** New purchase order, new design: one card per product with a stepper and the cost of one. */
export function PoDraftLines({
  lines,
  onQty,
  onCost,
  onRemove,
}: {
  lines: PoDraftLine[];
  onQty: (index: number, n: number) => void;
  onCost: (index: number, v: string) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <ul className="nkx-lines">
      {lines.map((l, i) => {
        const qty = Number(l.qty) || 0;
        const cost = Number(l.cost.replace(/,/g, '')) || 0;
        return (
          <li key={l.itemId} className="nk-card">
            <div className="nkx-line-h">
              <span>
                <b>{l.title}</b>
                <small>{[l.sku, l.note].filter(Boolean).join(' · ')}</small>
              </span>
              <Stepper value={qty} onChange={(n) => onQty(i, n)} label={`Quantity of ${l.title}`} />
            </div>
            <div className="nkx-line-f nkx-line-end">
              <label>
                Cost of one
                <input inputMode="decimal" value={l.cost} placeholder="0" onChange={(e) => onCost(i, e.target.value)} />
              </label>
              <span className="nkx-line-total">
                <small>Line</small>
                <b className="nk-code">{money(qty * cost)}</b>
              </span>
              <button type="button" className="nkx-btn" aria-label={`Remove ${l.title}`} onClick={() => onRemove(i)}>
                Remove
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
