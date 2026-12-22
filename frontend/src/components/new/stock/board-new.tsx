'use client';

/**
 * Stock board, new design: the answer first (what has nothing to sell), then
 * what to act on, worst first. State and handlers stay in the page.
 */
import Link from 'next/link';
import { Download, Plus, RefreshCw, ShoppingCart, Upload } from 'lucide-react';
import { fmtDateTime } from '@/lib/utils';
import type { InventoryItem, InventorySummary } from '@/lib/inventory';
import { money } from '@/components/inventory/shared';
import { ActRow, Life, Say, Sum, Word } from './stock-parts';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function StockBoardHead({
  summary,
  storeCount,
  locationCount,
  lastSync,
  syncing,
  multiStore,
  onSync,
  onExport,
}: {
  summary: InventorySummary | null;
  storeCount: number;
  locationCount: number;
  lastSync: string | null;
  syncing: boolean;
  multiStore: boolean;
  onSync: () => void;
  onExport: () => void;
}) {
  // a failed or empty answer is not a summary
  if (summary && typeof summary.availableUnits !== 'number') summary = null;
  const out = summary?.outCount ?? 0;
  const low = summary?.lowCount ?? 0;
  const first = !summary
    ? 'Stock'
    : out > 0
      ? `${plural(out, 'product has', 'products have')} nothing to sell.`
      : low > 0
        ? `${plural(low, 'product runs', 'products run')} low.`
        : 'Everything counted has stock.';
  return (
    <>
      <div className="nk-head">
        <div>
          <h1>Stock</h1>
          <p>
            {plural(storeCount, 'shop', 'shops')}, {plural(locationCount, 'place', 'places')}
            {lastSync ? `, read ${fmtDateTime(lastSync)}` : ''}
            {syncing ? ', reading now' : ''}
          </p>
        </div>
        <div className="nkx-acts">
          <Link href="/inventory/counts?import=1" className="nkx-btn">
            <Upload size={18} aria-hidden="true" /> Bring a list
          </Link>
          <button type="button" className="nkx-btn" onClick={onExport}>
            <Download size={18} aria-hidden="true" /> Download
          </button>
          <button type="button" className="nkx-btn" onClick={onSync} disabled={syncing}>
            <RefreshCw size={18} aria-hidden="true" /> {syncing ? 'Reading' : multiStore ? 'Read all shops' : 'Read the shop'}
          </button>
          <Link href="/inventory/products/new" className="nkx-btn">
            <Plus size={18} aria-hidden="true" /> New product
          </Link>
          <Link href="/inventory/purchase-orders/new" className="nkx-btn ink">
            <ShoppingCart size={18} aria-hidden="true" /> New purchase order
          </Link>
        </div>
      </div>
      <Say
        sub={
          summary ? (
            <>
              {money(summary.stockValue)} lies on your shelves, at cost
              {summary.itemsWithoutCost ? `. ${plural(summary.itemsWithoutCost, 'product has', 'products have')} no cost yet` : ''}.
            </>
          ) : undefined
        }
      >
        {first}
      </Say>
    </>
  );
}

/** What needs a person, worst first. Each row sets the same filter the old tiles set. */
export function StockActFirst({
  summary,
  status,
  setStatus,
  onConflicts,
}: {
  summary: InventorySummary | null;
  status: string;
  setStatus: (s: string) => void;
  onConflicts: () => void;
}) {
  if (!summary || typeof summary.availableUnits !== 'number') return <div className="nk-skel" style={{ height: 132 }} />;
  const s = summary;
  const held = s.heldUnits ?? 0;
  const rows: React.ReactNode[] = [];
  if (s.oversoldCount) rows.push(<ActRow key="ov" n={s.oversoldCount} tone="stop" title="Sold more than is on the shelf" sub="Orders wait for these" active={status === 'oversold'} onClick={() => setStatus(status === 'oversold' ? '' : 'oversold')} />);
  if (s.outCount) rows.push(<ActRow key="out" n={s.outCount} tone="stop" title="Nothing to sell" sub="Out of stock" active={status === 'out'} onClick={() => setStatus(status === 'out' ? '' : 'out')} />);
  if (s.conflicts) rows.push(<ActRow key="cf" n={s.conflicts} tone="stop" title="Your shops disagree" sub="Pick the right number once" onClick={onConflicts} />);
  if (s.pushFailed) rows.push(<ActRow key="pf" n={s.pushFailed} tone="stop" title="A shop did not take a number" sub="Open them and send again" active={status === 'attention'} onClick={() => setStatus(status === 'attention' ? '' : 'attention')} />);
  if (s.notCountedCount) rows.push(<ActRow key="nc" n={s.notCountedCount} tone="wait" title="Not counted yet" sub="Their number is a guess until someone counts" active={status === 'not_counted'} onClick={() => setStatus(status === 'not_counted' ? '' : 'not_counted')} />);
  if (s.lowCount) rows.push(<ActRow key="low" n={s.lowCount} tone="wait" title="Running low" sub="See Alerts for the days left" active={status === 'low'} onClick={() => setStatus(status === 'low' ? '' : 'low')} />);
  if (s.incomingUnits) rows.push(<ActRow key="in" n={s.incomingUnits} title="On the way" sub="Pieces on open purchase orders" active={status === 'incoming'} onClick={() => setStatus(status === 'incoming' ? '' : 'incoming')} />);
  return (
    <div className="nkx-two">
      <Sum
        parts={[
          { v: s.availableUnits, label: 'on the shelf' },
          { v: held, label: 'held for orders', sign: '−' },
          { v: s.availableUnits - held, label: 'ready to sell', sign: '=', tone: s.availableUnits - held <= 0 ? 'stop' : undefined },
        ]}
      />
      <section className="nk-card nk-flush">
        <div className="nk-card-h">
          <h2>Do first</h2>
        </div>
        {rows.length ? rows : <p className="nk-empty">Nothing needs you. {s.skus} products are in order.</p>}
      </section>
    </div>
  );
}

/** "Lasts" cell: the line and the words. */
export function LastsCell({ r }: { r: InventoryItem }) {
  if (r.isBundle) return <span className="nk-muted nk-sm">Built from its parts</span>;
  if (r.counted === false) return <Word tone="wait">Not counted yet</Word>;
  const ready = r.readyToSell ?? r.available;
  const over = (r.oversold ?? 0) > 0;
  const out = ready <= 0;
  return (
    <span className="nkx-lasts">
      <Life days={r.daysCover} out={out} />
      {over ? (
        <Word tone="stop">Oversold {r.oversold}</Word>
      ) : out ? (
        <Word tone="stop">Nothing to sell</Word>
      ) : r.daysCover == null ? (
        <span className="nk-muted nk-sm">{r.status === 'low' ? <Word tone="wait">Low</Word> : 'No sales yet'}</span>
      ) : (
        <Word tone={r.status === 'low' ? 'wait' : undefined}>
          Lasts {Math.round(r.daysCover)} {Math.round(r.daysCover) === 1 ? 'day' : 'days'}
        </Word>
      )}
    </span>
  );
}
