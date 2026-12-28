'use client';

/**
 * Orders analytics ("Order report") in the NEW design. The page owns the data,
 * the period, the store and the basis; this file only draws them. The numbers
 * are the same fields the legacy page shows.
 */
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { AgentRow, CourierRow, Kpi, OrdersAnalytics, PresetKey, TrendRow } from '@/components/orders/orders-analytics-types';
import { Courier, Paper, Rs, num, sym } from '@/components/new/money/parts';
import { StorePill } from '@/components/store-pill';
import { SALES_BASIS_HINT, useSalesBasis } from '@/lib/sales-basis';
import { NET_HELP } from '@/components/ui/sales-breakdown';

const n0 = (v: number) => v.toLocaleString('en-US');
const COMPARE: Record<PresetKey, string> = {
  today: 'yesterday',
  yesterday: 'the day before',
  month: 'last month',
  last_month: 'the month before',
  custom: 'the same number of days before',
};

/** "Up 12% on last month (Rs 82,851)". Null when there is nothing to compare. */
function Change({ k, vs, fmt, invert }: { k: Kpi; vs: string; fmt: (v: number) => string; invert?: boolean }) {
  if (k.prev == null) return null;
  if (k.deltaPct == null) return <span>{vs} {fmt(k.prev)}</span>;
  if (k.deltaPct === 0) return <span>Same as {vs}</span>;
  const up = k.deltaPct > 0;
  return (
    <span>
      <b className={up !== !!invert ? 'nk-up' : 'nk-down'}>{up ? 'Up' : 'Down'} {Math.abs(k.deltaPct)}%</b> on {vs} ({fmt(k.prev)})
    </span>
  );
}

type Show = 'net' | 'gross' | 'orders';
const valueOf = (r: TrendRow, s: Show) => (s === 'orders' ? r.orders : s === 'gross' ? r.gross ?? r.sales : r.net ?? r.sales);

function Trend({ data, fmt }: { data: OrdersAnalytics; fmt: (v: number) => string }) {
  const [show, setShow] = useState<Show>('net');
  const hour = data.range.granularity === 'hour';
  const label = (b: string) => (hour ? b.slice(11, 16) : `${Number(b.slice(8, 10))}/${Number(b.slice(5, 7))}`);
  const vals = data.trend.map((r) => Math.max(0, valueOf(r, show)));
  const max = Math.max(1, ...vals);
  const best = vals.indexOf(Math.max(...vals));
  return (
    <Paper
      title={hour ? 'Hour by hour' : 'Day by day'}
      link={
        <div className="nko-seg" role="group" aria-label="What the columns show">
          {([['net', 'Net'], ['gross', 'Gross'], ['orders', 'Orders']] as Array<[Show, string]>).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>
          ))}
        </div>
      }
    >
      {data.trend.length === 0 ? (
        <p className="nko-muted">No orders in this period.</p>
      ) : (
        <>
          <div className="nk-cols" role="img" aria-label={`Best ${hour ? 'hour' : 'day'} ${label(data.trend[best].bucket)}, ${show === 'orders' ? `${n0(vals[best])} orders` : fmt(vals[best])}`}>
            {data.trend.map((r, i) => (
              <i
                key={r.bucket}
                className={i === best ? 'on' : ''}
                style={{ height: `${Math.max(1, (vals[i] / max) * 100)}%` }}
                title={`${label(r.bucket)}: net ${fmt(valueOf(r, 'net'))}, gross ${fmt(valueOf(r, 'gross'))}, ${n0(r.orders)} orders`}
              />
            ))}
          </div>
          <div className="nk-cols-x">
            <span>{label(data.trend[0].bucket)}</span>
            <span>
              best {label(data.trend[best].bucket)}: {show === 'orders' ? `${n0(vals[best])} orders` : fmt(vals[best])}
            </span>
            <span>{label(data.trend[data.trend.length - 1].bucket)}</span>
          </div>
        </>
      )}
    </Paper>
  );
}

/** One step of "from gross to net": the bar is the share of gross. */
function Step({ name, sub, v, of, cur, kind }: { name: string; sub?: string; v: number; of: number; cur: string | null; kind: 'start' | 'less' | 'end' }) {
  const share = of > 0 ? Math.min(100, (Math.abs(v) / of) * 100) : 0;
  return (
    <div className={`nko-step ${kind}`}>
      <span className="nko-grow">
        <b>{name}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      <Rs v={v} cur={cur} size={kind === 'less' ? 20 : 24} minus={kind === 'less' && v > 0} tone={kind === 'less' ? 'stop' : undefined} />
      <i><span style={{ width: `${share}%` }} /></i>
    </div>
  );
}

function CourierLine({ c, cur }: { c: CourierRow; cur: string | null }) {
  const all = Math.max(1, c.delivered + c.failed + c.inTransit);
  return (
    <div className="nko-rowline">
      <div className="flex items-center gap-3">
        <span className="nko-grow"><Courier k={c.courier} /><span className="sr-only">{c.courierName}</span></span>
        <span className="text-right">
          <Rs v={c.codOutstanding} cur={cur} size={20} />
          <small className="nko-muted block text-[13px]">still to pay you</small>
        </span>
      </div>
      <div className="nko-split" aria-hidden="true">
        <i className="go" style={{ width: `${(c.delivered / all) * 100}%` }} />
        <i className="move" style={{ width: `${(c.inTransit / all) * 100}%` }} />
        <i className="stop" style={{ width: `${(c.failed / all) * 100}%` }} />
      </div>
      <p className="nko-muted text-[14px]">{n0(c.delivered)} delivered, {n0(c.inTransit)} on the way, {n0(c.failed)} failed</p>
    </div>
  );
}

function AgentLine({ a, max }: { a: AgentRow; max: number }) {
  return (
    <div className="nko-rowline">
      <div className="flex items-baseline gap-3">
        <b className="nko-grow nko-cut">{a.name}</b>
        <span className="nko-muted text-[14px]">{n0(a.orders)} order{a.orders === 1 ? '' : 's'}</span>
        <span className="min-w-[92px] text-right">{a.amount > 0 ? <Rs v={a.amount} cur={a.currency} size={20} /> : '—'}</span>
      </div>
      <div className="nko-meter"><i style={{ width: `${(Math.max(0, a.amount) / max) * 100}%` }} /></div>
    </div>
  );
}

export function OrderReportNew({
  data, loading, preset, setPreset, presets, customFrom, setCustomFrom, customTo, setCustomTo, stores, storeFilter, setStoreFilter,
}: {
  data: OrdersAnalytics | null;
  loading: boolean;
  preset: PresetKey;
  setPreset: (p: PresetKey) => void;
  presets: Array<{ key: PresetKey; label: string }>;
  customFrom: string;
  setCustomFrom: (v: string) => void;
  customTo: string;
  setCustomTo: (v: string) => void;
  stores: Array<{ id: number; label: string }>;
  storeFilter: number | 'all';
  setStoreFilter: (v: number | 'all') => void;
}) {
  const [basis, setBasis] = useSalesBasis();
  const cur = data?.currency ?? null;
  const fmt = (v: number) => `${v < 0 ? '−' : ''}${sym(cur)} ${num(Math.abs(Math.round(v)))}`;
  const vs = COMPARE[preset];

  return (
    <div className="nko-page embedded">
      <div className="nko-head">
        <div className="nko-grow">
          <h1>Order report</h1>
          <p>{SALES_BASIS_HINT[basis]}</p>
        </div>
      </div>

      <div className="nko-tools">
        <div className="nko-scrollx">
          <div className="nko-seg" role="group" aria-label="Period">
            {presets.map((p) => (
              <button key={p.key} type="button" aria-pressed={preset === p.key} onClick={() => setPreset(p.key)}>{p.label}</button>
            ))}
          </div>
        </div>
        <div className="nko-seg" role="group" aria-label="Count sales by">
          <button type="button" aria-pressed={basis === 'order'} onClick={() => setBasis('order')}>By order day</button>
          <button type="button" aria-pressed={basis === 'ship'} onClick={() => setBasis('ship')}>By ship day</button>
        </div>
        {stores.length > 1 ? (
          <select className="nko-sel" aria-label="Store" value={String(storeFilter)} onChange={(e) => setStoreFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
            <option value="all">All stores</option>
            {stores.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        ) : null}
      </div>
      {preset === 'custom' ? (
        <div className="nko-day">
          <input type="date" aria-label="From" value={customFrom} max={customTo} onChange={(e) => setCustomFrom(e.target.value)} />
          <span>to</span>
          <input type="date" aria-label="To" value={customTo} min={customFrom} onChange={(e) => setCustomTo(e.target.value)} />
        </div>
      ) : null}

      {!data ? (
        <div className="nko-card pad flex justify-center py-14">
          {loading ? <Loader2 size={28} className="animate-spin nko-muted" /> : <p className="nko-muted">The report did not load. Pick the period again.</p>}
        </div>
      ) : (
        <Body data={data} loading={loading} basis={basis} fmt={fmt} vs={vs} preset={preset} />
      )}
    </div>
  );
}

function Body({ data, loading, basis, fmt, vs, preset }: {
  data: OrdersAnalytics; loading: boolean; basis: 'order' | 'ship'; fmt: (v: number) => string; vs: string; preset: PresetKey;
}) {
  const cur = data.currency;
  const k = data.kpis;
  const net = k.net ?? k.salesActive;
  const gross = k.gross ?? k.sales;
  const b = data.salesBreakdown;
  const d = data.delivery;
  const ship = basis === 'ship' && b?.basis === 'ship';
  const shippedGross = (b?.shippedNet ?? 0) + (b?.discounts ?? 0);
  const other = Math.max(0, d.shipped - d.delivered - d.failed);
  const base = Math.max(1, d.delivered + d.failed + other);
  const maxAgent = Math.max(1, ...data.byAgent.map((a) => a.amount));
  const split = data.multiStore && data.storeSplit?.length ? data.storeSplit : null;

  return (
    <div className="nk-grid" style={loading ? { opacity: 0.6, pointerEvents: 'none' } : undefined}>
      <div className="nk-stack">
        <Paper>
          <p className="nkm-lbl" title={NET_HELP}>Net sales</p>
          <p className="nk-hero nkm-hero"><small>{sym(cur)}</small>{net.value < 0 ? '−' : ''}{num(Math.abs(Math.round(net.value)))}</p>
          <p className="nkm-say">
            {k.orders.value === 0
              ? preset === 'today' ? 'No orders yet today.' : 'No orders in this period.'
              : <Change k={net} vs={vs} fmt={fmt} />}
          </p>
        </Paper>

        <Trend data={data} fmt={fmt} />

        {b ? (
          <Paper title={ship ? 'From shipped to net' : 'From gross to net'}>
            {ship ? (
              <>
                <Step kind="start" name="Shipped sales" sub={`${n0(b.shippedOrders ?? 0)} orders, before discounts`} v={shippedGross} of={shippedGross} cur={cur} />
                <Step kind="less" name="Discounts" v={b.discounts} of={shippedGross} cur={cur} />
                <Step kind="less" name="Returns received" sub={`${n0(b.returnsParcels ?? 0)} parcels${b.rtoRate != null ? `, ${b.rtoRate}% of what you shipped` : ''}`} v={b.returnsReceived ?? 0} of={shippedGross} cur={cur} />
                <Step kind="end" name="Net sales" v={net.value} of={shippedGross} cur={cur} />
              </>
            ) : (
              <>
                <Step kind="start" name="Gross sales" sub={`${n0(b.orders)} orders, before discounts`} v={b.gross} of={b.gross} cur={cur} />
                <Step kind="less" name="Discounts" v={b.discounts} of={b.gross} cur={cur} />
                <Step kind="less" name="Cancelled before shipping" sub={`${n0(b.cancelledOrders)} orders`} v={b.cancelled} of={b.gross} cur={cur} />
                <Step kind="less" name="Returned" sub={`${n0(b.returnedOrders)} parcels`} v={b.returned} of={b.gross} cur={cur} />
                <Step kind="end" name="Net sales" sub={`${n0(b.keptOrders)} orders kept`} v={b.net} of={b.gross} cur={cur} />
              </>
            )}
            {b.shipping > 0 || b.tax > 0 ? (
              <p className="nko-muted mt-3 text-[14px]">Not in sales: {fmt(b.shipping)} delivery charged{b.tax ? ` and ${fmt(b.tax)} tax` : ''}.</p>
            ) : null}
            {b.noBreakdown ? <p className="nko-note wait mt-3">{n0(b.noBreakdown)} older orders have no discount detail yet, so gross is a little low.</p> : null}
          </Paper>
        ) : null}

        <Paper title="The figures" flush>
          {([
            ['Gross sales', gross, true, false],
            ['Delivered value', k.deliveredAmount, true, false],
            ['Returned value', k.failedAmount, true, true],
            ['All orders', k.orders, false, false],
            ['Orders not cancelled or failed', k.ordersNet, false, false],
            ['Delivered orders', k.delivered, false, false],
          ] as Array<[string, Kpi, boolean, boolean]>).map(([name, v, isMoney, invert]) => (
            <div key={name} className="nko-li">
              <span className="nko-grow">
                <span className="t">{name}</span>
                <span className="s"><Change k={v} vs={vs} fmt={isMoney ? fmt : n0} invert={invert} /></span>
              </span>
              {isMoney ? <Rs v={Math.round(v.value)} cur={cur} size={24} /> : <span className="nk-code" style={{ fontSize: 24 }}>{n0(v.value)}</span>}
            </div>
          ))}
        </Paper>
      </div>

      <div className="nk-stack">
        <Paper title="Parcels">
          <p className="nk-big" style={{ fontSize: 46 }}>{d.deliveryRate == null ? '—' : `${d.deliveryRate}%`}</p>
          <p className="nkm-say mt-1">{n0(d.delivered)} of {n0(d.shipped)} shipped parcels were delivered.</p>
          <div className="nko-split tall" aria-hidden="true">
            <i className="go" style={{ width: `${(d.delivered / base) * 100}%` }} />
            <i className="move" style={{ width: `${(other / base) * 100}%` }} />
            <i className="stop" style={{ width: `${(d.failed / base) * 100}%` }} />
          </div>
          <div className="nko-key">
            <span><i className="go" />Delivered <b>{n0(d.delivered)}</b></span>
            <span><i className="move" />Not finished <b>{n0(other)}</b></span>
            <span><i className="stop" />Failed <b>{n0(d.failed)}</b></span>
          </div>
        </Paper>

        <Paper title="Cash on delivery">
          <div className="nk-pair">
            <span><small>Couriers still hold</small><Rs v={d.codOutstanding} cur={cur} size={32} /></span>
            <span><small>Paid to you</small><Rs v={d.codCollected} cur={cur} size={32} /></span>
          </div>
        </Paper>

        {split ? (
          <Paper title="By store">
            {split.map((s) => {
              const v = s.net ?? s.sales;
              const top = Math.max(1, ...split.map((x) => x.net ?? x.sales));
              return (
                <div key={s.storeId} className="nko-rowline">
                  <div className="flex items-center gap-3">
                    <span className="nko-grow"><StorePill storeId={s.storeId} label={s.label} /></span>
                    <span title={s.gross != null ? `Gross ${fmt(s.gross)}` : undefined}><Rs v={v} cur={cur} size={22} /></span>
                  </div>
                  <div className="nko-meter"><i style={{ width: `${(Math.max(0, v) / top) * 100}%` }} /></div>
                  <p className="nko-muted text-[14px]">
                    {n0(s.orders)} orders, {n0(s.delivered)} delivered{s.deliveryRate == null ? '' : ` (${s.deliveryRate}%)`}, couriers hold {fmt(s.codOutstanding)}
                  </p>
                </div>
              );
            })}
          </Paper>
        ) : null}

        <Paper title="By courier">
          {data.byCourier.length ? data.byCourier.map((c) => <CourierLine key={c.courier} c={c} cur={cur} />) : <p className="nko-muted">Nothing shipped in this period.</p>}
        </Paper>

        <Paper title="Orders made by your team">
          {data.byAgent.length ? (
            <>
              {data.byAgent.map((a) => <AgentLine key={a.userId} a={a} max={maxAgent} />)}
              <p className="nko-muted mt-3 text-[14px]">Net sales, so cancelled and returned orders are already out.</p>
            </>
          ) : <p className="nko-muted">Nobody on the team made an order in this period.</p>}
        </Paper>
      </div>
    </div>
  );
}
