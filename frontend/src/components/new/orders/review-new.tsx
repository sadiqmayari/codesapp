'use client';

/** "Needs review" in the NEW design: parcels whose records disagree. The page
 *  owns the data and the unblock dialog; this file only draws the list. */
import Link from 'next/link';
import { Loader2, RefreshCw } from 'lucide-react';
import type { NeedsReviewRow } from '@/lib/couriers';
import { OrderNameButton } from '@/components/orders/order-detail-view';
import { Rs, Tag } from '@/components/new/money/parts';
import { fmtDate } from '@/lib/utils';

export function ReviewNew({ groups, rows, loading, error, onRefresh, onUnblock }: {
  groups: Array<{ kind: NeedsReviewRow['kind']; title: string; description: string; fix: string }>;
  rows: NeedsReviewRow[] | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onUnblock: (r: NeedsReviewRow) => void;
}) {
  return (
    <div className="nko-page">
      <div className="nko-head">
        <div className="nko-grow">
          <h1>Needs review</h1>
          <p>Parcels whose records disagree in a way that costs money. Nothing changes until you decide.</p>
        </div>
        <button type="button" className="nko-btn sm" onClick={onRefresh} disabled={loading}><RefreshCw size={17} className={loading ? 'animate-spin' : ''} /> Refresh</button>
      </div>
      {error ? (
        <div className="nko-card pad py-10 text-center"><b className="text-[18px]">The list did not load</b><p className="nko-muted mt-1">{error}</p></div>
      ) : !rows ? (
        <div className="nko-card pad flex justify-center py-14"><Loader2 size={28} className="animate-spin nko-muted" /></div>
      ) : rows.length === 0 ? (
        <div className="nko-card pad py-10 text-center"><b className="text-[18px]">Nothing to review</b><p className="nko-muted mt-1">Deliveries, returns and courier payments all agree.</p></div>
      ) : (
        groups.map((g) => {
          const list = rows.filter((r) => r.kind === g.kind);
          if (!list.length) return null;
          const short = g.kind === 'short_paid_marked_paid';
          const of = (r: NeedsReviewRow) => (short ? r.shortBy : r.amount);
          return (
            <section key={g.kind} className="nko-card">
              <div className="nko-rev-h">
                <span className="nko-grow"><h2>{g.title}</h2><p className="nko-muted">{g.description}</p></span>
                <span className="text-right"><Rs v={list.reduce((s, r) => s + (of(r) ?? 0), 0)} size={28} /><small className="nko-muted block text-[14px]">{list.length} parcel{list.length === 1 ? '' : 's'}</small></span>
              </div>
              <p className="nko-note wait mx-4 mb-3">{g.fix}</p>
              <ul>
                {list.map((r, i) => (
                  <li key={`${r.shipmentId ?? r.orderName}-${i}`} className="nko-rpl">
                    <span className="nko-grow">
                      <b className="text-[17px]"><OrderNameButton name={r.orderName} /></b>
                      <span className="nko-muted block break-words text-[14px]">{[r.courier, r.tracking].filter(Boolean).join(' ') || 'No courier'}{r.statement ? `, statement ${r.statement}` : ''}</span>
                      <span className="nko-muted block text-[14px]">
                        {r.deliveredAt ? `Delivered ${fmtDate(r.deliveredAt)}. ` : ''}
                        {r.receivedAt ? `Received back ${fmtDate(r.receivedAt)}${r.receivedBy ? ` by ${r.receivedBy}` : ''}.` : ''}
                      </span>
                      {r.contactId ? (
                        <span className="nko-links">
                          <Link href={`/contacts/${r.contactId}`} className="nk-a">Open customer</Link>
                          {r.contactBlocked ? <button type="button" className="nk-a" onClick={() => onUnblock(r)}>Unblock customer</button> : null}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex flex-col items-end gap-1.5">
                      <Rs v={of(r)} size={22} />
                      {short ? <small className="nko-muted text-[13px]">short</small> : null}
                      {r.contactBlocked ? <Tag tone="stop">Blocked</Tag> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
