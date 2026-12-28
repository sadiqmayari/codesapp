'use client';

/** Replacement parcels in the NEW design. The board
 *  (components/couriers/replacements-board.tsx) owns the list, the ticks, the
 *  labels and the load sheets; this file only draws them. */
import { FileText, Loader2, Printer, RefreshCw } from 'lucide-react';
import { COURIER_LABELS, STATUS_LABELS, type CourierType, type ReplacementBoardRow, type ShipmentStatus } from '@/lib/couriers';
import { Courier, Tag } from '@/components/new/money/parts';
import { CityCode } from '@/components/orders/board/slip-parts';

const TONE: Record<string, 'go' | 'wait' | 'stop' | 'move' | undefined> = {
  delivered: 'go', in_transit: 'move', out_for_delivery: 'move', attempted: 'wait', address_issue: 'stop', failed: 'stop', returned: 'stop',
};

export function ReplacementsNew({ groups, loading, sel, busy, onToggle, onToggleGroup, onLabels, onSheet, onRefresh }: {
  groups: Array<[CourierType, ReplacementBoardRow[]]>;
  loading: boolean;
  sel: Set<number>;
  busy: string | null;
  onToggle: (id: number) => void;
  onToggleGroup: (courier: CourierType, ids: number[]) => void;
  onLabels: (ids: number[]) => void;
  onSheet: (ids: number[]) => void;
  onRefresh: () => void;
}) {
  return (
    <div className="nko-page embedded">
      <div className="nko-head">
        <div className="nko-grow">
          <h1>Replacements</h1>
          <p>Parcels booked from a ticket. Send them from here; they stay out of the normal queue.</p>
        </div>
        <button type="button" className="nko-btn sm" onClick={onRefresh} disabled={loading}><RefreshCw size={17} className={loading ? 'animate-spin' : ''} /> Refresh</button>
      </div>

      {groups.length === 0 ? (
        <div className="nko-card pad py-12 text-center">
          {loading ? <Loader2 size={28} className="mx-auto animate-spin nko-muted" /> : (
            <><b className="text-[18px]">No replacement parcels</b><p className="nko-muted mt-1">Open a ticket and book a missing item or an exchange.</p></>
          )}
        </div>
      ) : (
        groups.map(([courier, list]) => {
          const ready = list.filter((r) => r.labelReady && !r.onLoadsheet).map((r) => r.id);
          const chosen = ready.filter((id) => sel.has(id));
          const allOn = ready.length > 0 && chosen.length === ready.length;
          return (
            <section key={courier} className="nko-card" aria-label={COURIER_LABELS[courier]}>
              <div className="nko-rpl-h">
                <Courier k={courier} big />
                <span className="nko-grow nko-muted">{list.length} parcel{list.length === 1 ? '' : 's'}{ready.length ? `, ${ready.length} to send` : ''}</span>
                {ready.length > 0 ? (
                  <button type="button" className="nk-a" onClick={() => onToggleGroup(courier, ready)}>{allOn ? 'Clear' : `Pick all ${ready.length}`}</button>
                ) : null}
              </div>
              <ul>
                {list.map((r) => {
                  const can = r.labelReady && !r.onLoadsheet;
                  return (
                    <li key={r.id} className="nko-rpl">
                      {can ? (
                        <label className="nko-ctick"><input type="checkbox" checked={sel.has(r.id)} onChange={() => onToggle(r.id)} aria-label={`Pick ${r.orderName ?? r.id}`} /></label>
                      ) : <span className="w-[30px] flex-none" />}
                      <CityCode city={r.city} size="sm" />
                      <span className="nko-grow">
                        <b className="block font-bold leading-tight">{r.orderName || `#${r.id}`}</b>
                        <span className="nko-muted block text-[14px]">{[r.contactName, r.city].filter(Boolean).join(', ') || 'No name'}</span>
                        {r.trackingNumber ? (
                          <span className="block break-all text-[14px]">
                            {r.trackingUrl ? <a className="nk-a" href={r.trackingUrl} target="_blank" rel="noopener noreferrer">{r.trackingNumber}</a> : r.trackingNumber}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <Tag tone={TONE[String(r.status)]}>{STATUS_LABELS[r.status as ShipmentStatus] ?? r.status}</Tag>
                        {r.onLoadsheet ? <small className="nko-muted text-[13px]">On a load sheet</small> : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {chosen.length > 0 ? (
                <div className="nko-rpl-f">
                  <button type="button" className="nko-btn grow" disabled={busy != null} onClick={() => onLabels(chosen)}>
                    {busy === `labels:${chosen[0]}` ? <Loader2 size={18} className="animate-spin" /> : <Printer size={18} />} Print {chosen.length} label{chosen.length === 1 ? '' : 's'}
                  </button>
                  <button type="button" className="nko-btn go grow" disabled={busy != null} onClick={() => onSheet(chosen)}>
                    {busy === `ls:${chosen[0]}` ? <Loader2 size={18} className="animate-spin" /> : <FileText size={18} />} Make load sheet
                  </button>
                </div>
              ) : null}
            </section>
          );
        })
      )}
    </div>
  );
}
