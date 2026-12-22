'use client';

/**
 * Order again, new design: one card per supplier, a stepper per product, and
 * one pinned button that makes every draft order. The page owns the numbers.
 */
import Link from 'next/link';
import { fmtDate } from '@/lib/utils';
import type { PlanRow } from '@/lib/inventory-v3';
import { money } from '@/components/inventory/shared';
import { Stepper } from './count-new';
import { Word } from './stock-parts';

export interface ReorderGroup {
  supplierId: number | null;
  supplier: string;
  rows: PlanRow[];
}

export function ReorderNew({
  groups,
  qty,
  onQty,
  busy,
  onDraft,
  onDraftAll,
}: {
  groups: ReorderGroup[];
  qty: Record<number, string>;
  onQty: (itemId: number, n: number) => void;
  busy: string | null;
  onDraft: (g: ReorderGroup) => void;
  onDraftAll: () => void;
}) {
  const n = (r: PlanRow) => Number(qty[r.itemId]) || 0;
  const cost = (rows: PlanRow[]) => rows.reduce((a, r) => a + n(r) * (r.unitCost ?? 0), 0);
  const ready = groups.filter((g) => g.supplierId && g.rows.some((r) => n(r) > 0));
  return (
    <div className="nk-stack">
      {groups.map((g) => {
        const pieces = g.rows.reduce((a, r) => a + n(r), 0);
        return (
          <section key={g.supplierId ?? 'none'} className="nk-card nk-flush">
            <div className="nk-card-h nkx-sup-h">
              <h2>{g.supplier}</h2>
              <b className="nk-code">{money(cost(g.rows))}</b>
            </div>
            {g.rows.map((r) => (
              <div key={r.itemId} className="nkx-ro">
                <span className="nkx-ro-t">
                  <Link href={`/inventory?item=${r.itemId}`}>{r.title}</Link>
                  <small>
                    {r.out ? <Word tone="stop">Out</Word> : r.low ? <Word tone="wait">Low</Word> : null} {r.readyToSell} to sell
                    {r.incoming ? `, ${r.incoming} on the way` : ''}, sells {r.soldPerDay} a day
                    {r.stockoutOn ? `, runs out ${fmtDate(`${r.stockoutOn}T12:00:00Z`)}` : ''}
                  </small>
                  <small>{r.why}</small>
                </span>
                <span className="nkx-ro-q">
                  <Stepper value={n(r)} onChange={(v) => onQty(r.itemId, v)} label={`Order quantity for ${r.title}`} />
                  {r.unitCost != null && <small className="nk-code">{money(r.unitCost)} each</small>}
                </span>
              </div>
            ))}
            <div className="nkx-sup-f">
              {g.supplierId ? (
                <button type="button" className="nkx-btn ink" disabled={busy != null || pieces === 0} onClick={() => onDraft(g)}>
                  {busy === String(g.supplierId) ? 'Making' : `Make this order, ${pieces} ${pieces === 1 ? 'piece' : 'pieces'}`}
                </button>
              ) : (
                <p className="nk-muted nk-sm">Set a supplier on each product (open it, then Suppliers) to order these.</p>
              )}
            </div>
          </section>
        );
      })}
      {ready.length > 1 && (
        <div className="nkx-foot">
          <button type="button" className="nk-btn" disabled={busy != null} onClick={onDraftAll}>
            {busy === 'all' ? 'Making' : `Make ${ready.length} orders, ${money(ready.reduce((a, g) => a + cost(g.rows), 0))}`}
          </button>
        </div>
      )}
    </div>
  );
}
