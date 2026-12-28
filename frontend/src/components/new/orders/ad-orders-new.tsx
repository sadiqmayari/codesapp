'use client';

/**
 * Orders that came from an ad (chats opened by a Click-to-WhatsApp ad) in the
 * NEW design. OrdersList owns the period, search, paging, export and the order
 * drawer; this file only draws them.
 */
import { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Download, ExternalLink, Loader2, Megaphone, RefreshCw, Search, Truck, X } from 'lucide-react';
import type { CreatedOrderRow, OrdersResult } from '@/lib/orders';
import { fmtDate } from '@/lib/utils';
import { Rs, num, sym } from '@/components/new/money/parts';

const adOf = (r: CreatedOrderRow) => r.adHeadline || r.adSourceType || 'Ad without a name';
const human = (v: string) => v.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

function state(r: CreatedOrderRow): { t: string; tone: string } {
  if (r.cancelledAt) return r.returned ? { t: 'Returned', tone: 'stop' } : { t: r.cancelReason === 'voided' ? 'Voided' : 'Cancelled', tone: 'stop' };
  const f = (r.fulfillmentStatus ?? '').toUpperCase();
  if (f === 'FULFILLED') return { t: 'Sent', tone: 'move' };
  if (!f || f === 'UNFULFILLED') return { t: 'Not sent yet', tone: '' };
  return { t: human(f), tone: 'move' };
}
function pay(r: CreatedOrderRow): { t: string; tone: string } | null {
  if (r.cancelledAt || !r.financialStatus) return null;
  const f = r.financialStatus.toUpperCase();
  if (f === 'PAID') return { t: 'Paid', tone: 'go' };
  if (f === 'PENDING') return { t: 'Not paid yet', tone: 'wait' };
  return { t: human(f), tone: f.includes('REFUND') ? 'stop' : 'wait' };
}

export function AdOrdersNew<P extends string>({
  data, loading, error, preset, setPreset, presets, customFrom, setCustomFrom, customTo, setCustomTo, searchInput, setSearchInput, search,
  page, setPage, totalPages, firstRow, lastRow, reload, exportCsv, openOrder,
}: {
  data: OrdersResult | null;
  loading: boolean;
  error: string | null;
  preset: P;
  setPreset: (p: P) => void;
  presets: Array<{ key: P; label: string }>;
  customFrom: string;
  setCustomFrom: (v: string) => void;
  customTo: string;
  setCustomTo: (v: string) => void;
  searchInput: string;
  setSearchInput: (v: string) => void;
  search: string;
  page: number;
  setPage: (fn: (p: number) => number) => void;
  totalPages: number;
  firstRow: number;
  lastRow: number;
  reload: () => void;
  exportCsv: () => void;
  openOrder: (gid: string) => void;
}) {
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const total = data?.total ?? 0;
  const cur = data?.summary.currency ?? null;

  // Per ad, only when every order of the period is on this page (else the
  // split would be of one page and read like the whole period).
  const complete = total > 0 && total <= rows.length;
  const ads = useMemo(() => {
    const m = new Map<string, { orders: number; lost: number }>();
    for (const r of rows) {
      const a = m.get(adOf(r)) ?? { orders: 0, lost: 0 };
      a.orders += 1;
      if (r.cancelledAt) a.lost += 1;
      m.set(adOf(r), a);
    }
    return Array.from(m.entries()).sort((x, y) => y[1].orders - x[1].orders);
  }, [rows]);
  const top = ads[0]?.[1].orders ?? 1;

  return (
    <div className="nko-page embedded">
      <div className="nko-head">
        <div className="min-w-0 flex-[1_1_260px]">
          <h1>Orders from ads</h1>
          <p>Orders from chats that an ad opened on WhatsApp.</p>
        </div>
        <button type="button" className="nko-btn sm" onClick={exportCsv} disabled={!rows.length}><Download size={17} /> Save as CSV</button>
        <button type="button" className="nko-ib paper" aria-label="Refresh" onClick={reload} disabled={loading}>
          <RefreshCw size={19} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="nko-tools">
        <div className="nko-scrollx">
          <div className="nko-seg" role="group" aria-label="Period">
            {presets.map((p) => <button key={p.key} type="button" aria-pressed={preset === p.key} onClick={() => setPreset(p.key)}>{p.label}</button>)}
          </div>
        </div>
        <label className="nko-find">
          <Search size={18} aria-hidden="true" />
          <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Customer, phone or order number" aria-label="Find an order" />
          {searchInput ? <button type="button" aria-label="Clear" onClick={() => setSearchInput('')}><X size={18} /></button> : null}
        </label>
      </div>
      {preset === 'custom' ? (
        <div className="nko-day">
          <input type="date" aria-label="From" value={customFrom} max={customTo} onChange={(e) => setCustomFrom(e.target.value)} />
          <span>to</span>
          <input type="date" aria-label="To" value={customTo} min={customFrom} onChange={(e) => setCustomTo(e.target.value)} />
        </div>
      ) : null}

      {error ? (
        <div className="nko-note stop">
          <span className="nko-grow">{error}</span>
          <button type="button" className="font-bold underline" onClick={reload}>Try again</button>
        </div>
      ) : !data ? (
        <div className="nko-card pad flex justify-center py-14"><Loader2 size={28} className="animate-spin nko-muted" /></div>
      ) : total === 0 ? (
        <div className="nko-card pad flex flex-col items-center gap-2 py-12 text-center">
          <Megaphone size={30} className="nko-muted" />
          <p className="text-[17px] font-bold">{search ? `No order matches "${search}".` : 'No order came from an ad in this period.'}</p>
          {search ? (
            <button type="button" className="nko-btn sm" onClick={() => setSearchInput('')}>Clear the search</button>
          ) : (
            <p className="nko-muted max-w-[44ch] text-[15px]">Only ads that open a WhatsApp chat show here. Ads that send people to your store are under Marketing, Ads.</p>
          )}
        </div>
      ) : (
        <div className="nko-adgrid" style={loading ? { opacity: 0.6 } : undefined}>
          <div className="nk-stack">
            <section className="nko-card pad enter">
              <p className="nkm-lbl">Net sales from these orders</p>
              <p className="nk-hero nkm-hero"><small>{sym(cur)}</small>{num(Math.round(data.summary.totalValue))}</p>
              <p className="nkm-say">{total.toLocaleString('en-US')} order{total === 1 ? '' : 's'}{search ? ' found' : ''}. Discounts, delivery, cancelled and returned orders are already out.</p>
            </section>
            {complete ? (
              <section className="nko-card pad enter">
                <h2 className="nkm-lbl mb-1">Which ads</h2>
                {ads.map(([name, a]) => (
                  <div key={name} className="nko-rowline">
                    <div className="flex items-baseline gap-3">
                      <b className="nko-grow nk-cut2">{name}</b>
                      <span className="nk-code text-[20px]">{a.orders}</span>
                    </div>
                    <div className="nko-meter"><i style={{ width: `${(a.orders / top) * 100}%` }} /></div>
                    {a.lost ? <p className="nko-muted text-[14px]">{a.lost} cancelled or returned</p> : null}
                  </div>
                ))}
              </section>
            ) : null}
          </div>

          <div className="nk-stack">
            <div className="nko-carts one">
              {rows.map((r) => {
                const s = state(r);
                const p = pay(r);
                return (
                  <article key={r.orderGid} className="nko-cart">
                    <button type="button" className="nko-adtop" onClick={() => openOrder(r.orderGid)} aria-label={`Open order ${r.orderNo ?? ''}`}>
                      <span className="nko-grow">
                        <span className="flex items-center gap-2">
                          <span className="nk-code text-[20px]">{r.orderNo || 'No number'}</span>
                          <span className="nko-muted text-[14px]">{r.dateCreated ? fmtDate(r.dateCreated) : ''}</span>
                        </span>
                        <b className="nko-cname">{r.customerName || r.contactEmail || 'No name'}</b>
                        {r.city ? <span className="nko-muted block text-[14px]">{r.city}</span> : null}
                      </span>
                      <span style={r.cancelledAt ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}><Rs v={r.orderValue} cur={r.currency ?? cur} size={26} /></span>
                    </button>
                    {r.items.length ? (
                      <p className="text-[15px] nk-cut2" title={r.items.map((i) => `${i.quantity} × ${i.title}`).join(', ')}>
                        {r.items.map((i) => `${i.quantity} × ${i.title}${i.variantTitle ? ` (${i.variantTitle})` : ''}`).join(', ')}
                      </p>
                    ) : null}
                    <div className="nko-cmeta">
                      <span className={`nko-tag ${s.tone}`}>{s.t}</span>
                      {p ? <span className={`nko-tag ${p.tone}`}>{p.t}</span> : null}
                      <span className="nko-ad"><Megaphone size={15} aria-hidden="true" /> {adOf(r)}</span>
                    </div>
                    {r.tracking.length || r.adminUrl ? (
                      <div className="nko-links">
                        {r.tracking.map((t, i) => t.url ? (
                          <a key={i} className="nk-a" href={t.url} target="_blank" rel="noopener noreferrer"><Truck size={16} /> {[t.company, t.number].filter(Boolean).join(' ') || 'Track'}</a>
                        ) : (
                          <span key={i} className="nko-muted inline-flex items-center gap-1 text-[14px]"><Truck size={16} /> {[t.company, t.number].filter(Boolean).join(' ')}</span>
                        ))}
                        {r.adminUrl ? <a className="nk-a" href={r.adminUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Shopify</a> : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
            {totalPages > 1 ? (
              <div className="flex items-center justify-between gap-3">
                <span className="nko-muted text-[14px]">{firstRow} to {lastRow} of {total.toLocaleString('en-US')}</span>
                <span className="flex gap-2">
                  <button type="button" className="nko-btn sm" onClick={() => setPage((x) => Math.max(1, x - 1))} disabled={page <= 1 || loading}><ChevronLeft size={17} /> Back</button>
                  <button type="button" className="nko-btn sm" onClick={() => setPage((x) => Math.min(totalPages, x + 1))} disabled={page >= totalPages || loading}>Next <ChevronRight size={17} /></button>
                </span>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
