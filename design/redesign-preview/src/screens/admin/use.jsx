/* All shops together: how much of their room they use, and what happens to their parcels. */
import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { Card, Courier, DataList, Meter, Money, Pick, Seg, Tag, fmt, short, useApp } from '../../kit/index.jsx';
import { CARRY, flow, shop } from './data.js';
import { shopsNow, useAdm } from './state.js';
import { AdminScreen, Sum, addUp, cx } from './frame.jsx';
import { CapSheet, LimitSheet } from './shop-sheets.jsx';

/* --------------------------------------------------------------------- use */
const L = { contacts: 'C', people: 'P', templates: 'T' };
/** One line per shop, three letters on it. The right end is full. */
function Strip({ s }) {
  const app = useApp(); const top = s.use[0]; const gap = app.wide ? 4.6 : 8.4;
  /* letters that would cover each other step to the left */
  const at = {}; let edge = 200; s.use.forEach((u) => { at[u.k] = Math.min(100, u.p, edge - gap); edge = at[u.k]; });
  return (
    <div className="adm-strip"><button type="button" onClick={() => app.go('admin-client', { id: s.id, tab: 'plan' }, { push: true })}><b>{s.name}</b><small>{s.plan}</small></button>
      <div className="adm-track" data-small>{[...s.use].reverse().map((u) => <button type="button" data-small key={u.k} className={cx(u.p >= 95 && 'full', u === top && 'top')} style={{ left: `${at[u.k]}%` }} aria-label={`${u.word}: ${u.v} of ${u.max}`} onClick={() => app.open(<LimitSheet s={s} k={u.k} />)}>{L[u.k]}</button>)}</div>
      <span className={cx('adm-strip-v', top.p >= 95 && 'c-wait')}>{top.word} {top.p}%</span></div>
  );
}
/* shops pay one and a half times what the AI costs us */
const OURS = 1.5;
export function Usage({ tab = 'room' }) {
  const app = useApp(); const { m } = useAdm(); const [t, setT] = useState(tab); const shops = shopsNow(m).filter((s) => s.st !== 'wait');
  const tight = shops.filter((s) => s.use[0].p >= 95); const room = [...shops].sort((a, b) => b.use[0].p - a.use[0].p); const ai = shops.filter((s) => s.ai[0]).sort((a, b) => b.ai[1] - a.ai[1]); const none = shops.filter((s) => !s.ai[0]);
  const ans = ai.reduce((a, s) => a + s.ai[0], 0); const paid = ai.reduce((a, s) => a + s.ai[1], 0);
  const next = tight[0];
  return (
    <AdminScreen title="Use" sub="1 to 16 December">
      <div className="adm-seg"><Seg value={t} onChange={setT} items={[{ id: 'room', label: 'Room in the plan' }, { id: 'ai', label: 'AI answers' }]} /></div>
      {t === 'room' ? (
        <>
          <section className="card adm-alarm"><div><h2>{tight.length ? `${tight.length} shops have hardly any room left` : 'Every shop has room'}</h2><p>{tight.length ? <>{tight.map((s) => s.name).join(', ')}. {next.planId !== 'scale' ? 'A bigger plan would help them, and us.' : 'A bigger limit would help them.'}</> : 'Nobody is above 95 percent.'}</p></div></section>
          <Card title="How full each plan is" sub={app.wide ? 'C contacts, P people, T templates. Click a letter to give more room' : 'C contacts, P people, T templates'} pad={false}>
            <div className="adm-scale"><span>0</span><span>50%</span><span>Full</span></div>
            {room.map((s) => <Strip key={s.id} s={s} />)}
          </Card>
        </>
      ) : (
        <div className="w12"><section className="card adm-alarm"><div><h2>{fmt(ans)} answers</h2><p>They cost us <b>Rs {fmt(paid / OURS)}</b>, shops pay <b>Rs {fmt(paid)}</b> for them. One answer is about Rs {(paid / ans).toFixed(2)}.</p></div>
          {none.length > 0 && <p className="t-sm muted">{none.map((s) => s.name).join(', ')} {none.length === 1 ? 'does' : 'do'} not use AI.</p>}</section>
        <Card title="What each shop used" pad={false}>{ai.map((s) => <button type="button" key={s.id} className="adm-room" onClick={() => app.open(<CapSheet s={s} />)}><span className="row between base"><b>{s.name}</b><span className="num"><b>Rs {fmt(s.ai[1])}</b> <span className="muted">of {fmt(s.cap)}</span></span></span><Meter v={(s.ai[1] / Math.max(1, s.cap)) * 100} tone={s.ai[1] / s.cap > 0.8 ? 'wait' : ''} /><small className="muted">{fmt(s.ai[0])} answers</small></button>)}</Card></div>
      )}
    </AdminScreen>
  );
}

/* ------------------------------------------------------------------ orders */
const WHEN = { dec: { label: '1 to 16 December' }, nov: { label: 'November' } };
/* November is over: no parcel is on the way any more */
function month(s, when) {
  const f = flow(s); if (when === 'dec') return f;
  const k = { glow: 1.6, saddle: 1.5, kettle: 1.1, oak: 1.2, corner: 4.2, meher: 1.9 }[s.id] || 1.8; const placed = Math.round(f.placed * k); const cancelled = Math.round(placed * 0.074); const shipped = placed - cancelled;
  const rate = f.delivered / Math.max(1, f.delivered + f.back); const delivered = Math.round(shipped * (rate - 0.012)); return { placed, cancelled, shipped, way: 0, delivered, back: shipped - delivered, wait: 0 };
}
/** The river of orders: each step as wide as what is left. */
function River({ f }) {
  const P = ({ v, t, c, s }) => <div className={cx('adm-riv', c)}><span className="adm-riv-b" style={{ width: `${Math.max(1.5, (v / f.placed) * 100)}%` }} /><span className="adm-riv-t"><b className="code">{fmt(v)}</b><span>{t}{s && <small>{s}</small>}</span></span></div>;
  const done = f.delivered + f.back;
  return (
    <div className="adm-river"><P v={f.placed} t="Ordered" c="a" /><P v={f.shipped} t="Given to a courier" c="b" s={`${fmt(f.cancelled)} cancelled${f.wait ? `, ${fmt(f.wait)} still in the shop` : ''}`} />
      <P v={f.delivered} t="Delivered" c="go" s={`${Math.round((f.delivered / done) * 100)} of 100 finished`} /><P v={f.back} t="Came back" c="stop" />{f.way > 0 && <P v={f.way} t="On the way" c="way" />}</div>
  );
}
/** From the worst shop to the best shop of one courier. */
function Spread({ c, parcels }) {
  const x = (v) => `${((v - 60) / 40) * 100}%`;
  return (
    <div className="adm-sp"><div className="adm-sp-h"><Courier k={c.k} /><span className="grow muted t-sm">{fmt(parcels * c.share)} parcels</span><b className="code" style={{ fontSize: 26 }}>{c.rate}%</b></div>
      <div className="adm-sp-l"><i style={{ left: x(c.lo[1]), right: `calc(100% - ${x(c.hi[1])})` }} /><em className="lo" style={{ left: x(c.lo[1]) }} /><em className="hi" style={{ left: x(c.hi[1]) }} /><u style={{ left: x(c.rate) }} /></div>
      <div className="adm-sp-t"><span>{shop(c.lo[0]).name} {c.lo[1]}%</span><span>{shop(c.hi[0]).name} {c.hi[1]}%</span></div></div>
  );
}
export function Commerce() {
  const app = useApp(); const { m } = useAdm(); const [when, setWhen] = useState('dec'); const shops = shopsNow(m).filter((s) => s.st !== 'wait');
  const rows = shops.map((s) => { const f = month(s, when); const net = Math.round(when === 'dec' ? s.net : (s.net / s.orders) * f.placed * 0.94); return { ...s, f, net, pc: Math.round((f.delivered / Math.max(1, f.delivered + f.back)) * 100) }; }).sort((a, b) => b.f.placed - a.f.placed);
  const f = rows.reduce((a, r) => { Object.keys(r.f).forEach((k) => { a[k] = (a[k] || 0) + r.f[k]; }); return a; }, {}); const net = addUp(rows, (r) => r.net); const holds = CARRY.reduce((a, c) => a + c.holds, 0);
  const open = (r) => app.go('admin-client', { id: r.id }, { push: true });
  return (
    <AdminScreen title="Orders" sub="Of all shops together" under={<div className="adm-un"><Pick label="When" icon={CalendarDays} value={when} onChange={setWhen} options={Object.entries(WHEN).map(([id, x]) => ({ id, label: x.label }))} /></div>}>
      <div className="w21"><div className="stack">
        <section className="card adm-alarm"><div><h2>{Math.round((f.delivered / (f.delivered + f.back)) * 100)} of 100 parcels arrive</h2><p>Shops sold <Sum o={net} size={22} sh /> {when === 'dec' ? 'since 1 December' : 'in November'}, after returns and cancelled orders.</p></div><River f={f} /></section>
        <DataList title="Shop by shop" rows={rows} onOpen={open} cols={[
          { id: 'name', label: 'Shop', cell: (r) => <b>{r.name}</b> }, { id: 'p', label: 'Ordered', r: true, cell: (r) => fmt(r.f.placed) }, { id: 'c', label: 'Cancelled', r: true, cell: (r) => fmt(r.f.cancelled) }, { id: 'b', label: 'Came back', r: true, cell: (r) => fmt(r.f.back) }, { id: 'd', label: 'Arrive', cell: (r) => <span className={cx('adm-pc', r.pc < 82 && 'low')}><i style={{ width: `${r.pc * 0.6}px` }} />{r.pc}%</span> }, { id: 'n', label: 'Sold', r: true, cell: (r) => <Money v={r.net} cur={r.cur} size={19} sh /> },
        ]} card={(r) => <div className="adm-sc"><span className="grow"><b>{r.name}</b><small>{fmt(r.f.placed)} orders, <span className={r.pc < 82 ? 'c-wait' : ''}>{r.pc} of 100 arrive</span></small></span><Money v={r.net} cur={r.cur} size={22} sh /></div>} />
      </div>
      <Card title="Couriers" sub="Of 100 finished parcels, how many arrive. From the worst shop to the best" pad={false}>
        {CARRY.map((c) => <Spread key={c.k} c={c} parcels={f.shipped} />)}
        <p className="adm-hint">They hold Rs {short(holds)} for the shops right now, the biggest part Leopards. The same courier works much better for some shops: ask those how they pack and confirm.</p>
      </Card></div>
      {when === 'nov' && <Tag>Closed month, nothing changes any more</Tag>}
    </AdminScreen>
  );
}

