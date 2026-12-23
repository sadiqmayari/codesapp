'use client';

/**
 * What earns (stock analytics), new design: one sentence, four numbers that
 * matter, the lists to act on, and the products as cards on a phone.
 * Every figure comes from the page's own data and formatters.
 */
import type { InventoryProductAnalytics, Kpi, ProductAnalyticsRow } from '@/lib/inventory-analytics';
import { ActRow, Word } from './stock-parts';

type Fmt = (v: number | null) => string;
export interface AnalyticsFmt {
  compact: Fmt;
  intFmt: Fmt;
  pct: Fmt;
  mult: Fmt;
  days: Fmt;
}

/** Chart colours, from the design tokens (so dark mode follows). */
export const NEW_CHART = {
  grid: 'var(--nf-line)',
  tick: 'var(--nf-muted)',
  bar: 'var(--nf-ink)',
  line: 'var(--nf-move)',
  bar2: 'var(--nf-go)',
  line2: 'var(--nk-wait)',
  ref: 'var(--nk-faint)',
  a: 'var(--nf-ink)',
  b: 'var(--nf-move)',
  c: 'var(--nf-line)',
  quad: { star: 'var(--nf-go)', workhorse: 'var(--nf-ink)', niche: 'var(--nf-move)', dog: 'var(--nk-stop-text)', dead: 'var(--nk-faint)' },
} as const;

function Change({ k, invert }: { k: Kpi; invert?: boolean }) {
  if (k.deltaPct == null) return null;
  const up = k.deltaPct >= 0;
  const good = k.deltaPct === 0 ? null : invert ? !up : up;
  return (
    <span className={`nkx-chg${good == null ? '' : good ? ' go' : ' stop'}`}>
      {up ? 'up' : 'down'} {Math.abs(k.deltaPct)}%
    </span>
  );
}

function Num({ label, value, k, sub, invert }: { label: string; value: string; k: Kpi; sub?: string; invert?: boolean }) {
  return (
    <div className="nkx-num4">
      <small>{label}</small>
      <b className="nk-code">{value}</b>
      <span>
        <Change k={k} invert={invert} /> {sub}
      </span>
    </div>
  );
}

export function AnalyticsTop({
  s,
  f,
  compareLabel,
  reorderRows,
  deadRows,
  onOpen,
  onDead,
}: {
  s: InventoryProductAnalytics['summary'];
  f: AnalyticsFmt;
  compareLabel: string;
  reorderRows: ProductAnalyticsRow[];
  deadRows: ProductAnalyticsRow[];
  onOpen: (r: ProductAnalyticsRow) => void;
  /** show the products that sit unsold in the table below */
  onDead: () => void;
}) {
  const net = s.revenueNet.value ?? 0;
  const profit = s.grossProfit.value ?? 0;
  const out = s.outOfStock.value ?? 0;
  const low = s.lowStock.value ?? 0;
  const dead = s.deadStockCount.value ?? 0;
  const notCounted = s.notCounted?.value ?? 0;
  const lost = s.lostSales?.value ?? 0;
  const small: Array<[string, string]> = [
    ['Pieces sold', f.intFmt(s.unitsSold.value)],
    ['Came back', f.pct(s.returnRate.value)],
    ['Stock turns a year', f.mult(s.turnover.value)],
    ['Stock lasts', f.days(s.daysOnHand.value)],
    ['Profit per rupee of stock', f.mult(s.gmroi.value)],
    ['Products', f.intFmt(s.skus.value)],
  ];
  if (s.adSales) small.push(['Sold through ads', f.compact(s.adSales.value)]);
  return (
    <>
      <section className="nkx-say">
        <b>
          {net > 0 ? `${f.compact(net)} sold, ${f.compact(profit)} kept after cost.` : 'Nothing sold in this period.'}
        </b>
        <p>
          {f.pct(s.grossMargin.value)} margin{compareLabel ? ', changes are against the period before' : ''}.
          {lost > 0 ? ` About ${f.compact(lost)} was missed while products were out.` : ''}
        </p>
      </section>

      <section className="nk-card nkx-nums">
        <Num label="Net sales" value={f.compact(s.revenueNet.value)} k={s.revenueNet} />
        <Num label="Kept after cost" value={f.compact(s.grossProfit.value)} k={s.grossProfit} sub={`${f.pct(s.grossMargin.value)} margin`} />
        <Num label="Sold of what you had" value={f.pct(s.sellThrough.value)} k={s.sellThrough} />
        <Num label="Stock on shelves" value={f.compact(s.stockValue.value)} k={s.stockValue} sub={`${f.intFmt(s.onHandUnits.value)} pieces`} />
      </section>

      <div className="nkx-two">
        <section className="nk-card nk-flush">
          <div className="nk-card-h">
            <h2>Do first</h2>
          </div>
          {out > 0 && <ActRow n={out} tone="stop" title="Nothing to sell" sub="Out of stock" href="/inventory?status=out" />}
          {reorderRows.length > 0 && <ActRow n={reorderRows.length} tone="wait" title="Order again" sub="They run out before a delivery can arrive" href="/inventory/reorder" />}
          {low > 0 && <ActRow n={low} tone="wait" title="Running low" href="/inventory?status=low" />}
          {dead > 0 && <ActRow n={dead} title="Not selling" sub={`${f.compact(s.deadStockValue.value)} sits on the shelf`} onClick={onDead} />}
          {notCounted > 0 && <ActRow n={notCounted} tone="wait" title="Not counted yet" sub="Their stock number is a guess" href="/inventory?status=not_counted" />}
          {out + reorderRows.length + low + dead + notCounted === 0 && <p className="nk-empty">Nothing needs you here.</p>}
        </section>
        <section className="nk-card">
          <div className="nk-card-h">
            <h2>Also</h2>
          </div>
          <dl className="nkx-dl">
            {small.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd className="nk-code">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {(reorderRows.length > 0 || deadRows.length > 0) && (
        <div className="nkx-two even">
          {reorderRows.length > 0 && (
            <section className="nk-card nk-flush">
              <div className="nk-card-h">
                <h2>Order these again</h2>
              </div>
              {reorderRows.map((r) => (
                <button key={r.key} type="button" className="nk-li" onClick={() => onOpen(r)}>
                  <span className="grow">
                    <b>{r.title}</b>
                    <small>{r.daysOfCover == null ? 'Nothing left' : `Lasts ${Math.round(r.daysOfCover)} days`}</small>
                  </span>
                  <Word tone="wait">+{r.suggestedReorderQty}</Word>
                </button>
              ))}
            </section>
          )}
          {deadRows.length > 0 && (
            <section className="nk-card nk-flush">
              <div className="nk-card-h">
                <h2>Sitting unsold</h2>
              </div>
              {deadRows.map((r) => (
                <button key={r.key} type="button" className="nk-li" onClick={() => onOpen(r)}>
                  <span className="grow">
                    <b>{r.title}</b>
                    <small>{f.intFmt(r.onHand)} on the shelf, none sold</small>
                  </span>
                  <b className="nk-code nkx-num">{f.compact(r.stockValue)}</b>
                </button>
              ))}
            </section>
          )}
        </div>
      )}
    </>
  );
}

/** The product table as cards (phones). */
export function AnalyticsCards({ rows, f, onOpen }: { rows: ProductAnalyticsRow[]; f: AnalyticsFmt; onOpen: (r: ProductAnalyticsRow) => void }) {
  if (!rows.length) return <p className="nk-empty">No products match.</p>;
  return (
    <ul className="nkx-lines nkx-pad">
      {rows.slice(0, 60).map((r) => (
        <li key={r.key}>
          <button type="button" className="nk-card nkx-pa" onClick={() => onOpen(r)}>
            <span className="nkx-line-h">
              <span>
                <b>{r.title}</b>
                <small>{[r.sku, r.category].filter(Boolean).join(' · ')}</small>
              </span>
              <b className="nk-code nkx-num">{f.compact(r.revenueNet)}</b>
            </span>
            <span className="nkx-pa-f">
              <span>{f.intFmt(r.unitsSold)} sold</span>
              {r.unitsSold > 0 && <span className={r.margin < 0 ? 'stop' : undefined}>{f.pct(r.margin)} margin</span>}
              {!r.isBundle && <span>{f.intFmt(r.onHand)} on shelf</span>}
              {r.returnedUnits > 0 && <span className={r.returnRate >= 10 ? 'stop' : undefined}>{f.pct(r.returnRate)} came back</span>}
              {r.reorderFlag && <Word tone="wait">{r.daysOfCover == null ? 'Out' : `${Math.round(r.daysOfCover)} days left`}</Word>}
            </span>
          </button>
        </li>
      ))}
      {rows.length > 60 && <li className="nk-muted nk-sm">Showing the first 60. Search to find the rest.</li>}
    </ul>
  );
}
