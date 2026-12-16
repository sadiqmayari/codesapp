/* One person: the own page and the page a manager opens before a talk. */
import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { Avatar, Btn, Card, City, Figures, Lines, Link, Meter, Money, Note, Pick, Ring, Row, Screen, Sheet, Tag, fmt, useApp } from '../../kit/index.jsx';
import { person } from '../../data/shop.js';
import { Move } from './board.jsx';
import { BACK, DAYS, FLOOR, FLOW, SALES, STORE, com, cx, first, onDay, pace, run } from './data.js';

/** Level and days in a row, in one line. A tap says what they are. */
function Level({ lv, at, next, days, how }) {
  const app = useApp();
  return <Row title={`Level ${lv}, ${days} days in a row`} onClick={() => app.open(
    <Sheet title={`Level ${lv}`} sub={`${days} days in a row`} foot={<Btn full onClick={() => app.close()}>Close</Btn>}><div className="stack">
      <div><div className="row between"><b>{fmt(at)} points</b><span className="muted">level {lv + 1} at {fmt(next)}</span></div><div className="mt8"><Meter v={(at / next) * 100} /></div></div>
      <p>{how} Points from all months stay, so a level never goes down.</p><p className="muted">Days in a row count the days you worked. Sundays, holidays and leave do not break it.</p></div></Sheet>)} />;
}

/** What became of the orders, four rows on one scale. */
function Flow({ p, f }) {
  const rows = [[p.orders, 'created', 'var(--c-quiet)'], [f.ship, 'sent', 'var(--c3)', `${p.orders - f.ship} not sent yet or cancelled`], [f.done, 'delivered', 'var(--c1)', `${f.way} still on the way`], [f.back, 'came back', 'var(--c2)', `${p.ret} of 100 that were sent, team: 16`]];
  return <div className="col">{rows.map(([n, t, c, s]) => <div key={t} className="pe-fl"><span className="code">{n}</span><span className="grow"><b>{t}</b><i style={{ width: `${(n / p.orders) * 100}%`, background: c }} />{s && <small>{s}</small>}</span></div>)}</div>;
}

export function MyPerformance() {
  const app = useApp(); return app.role === 'packer' ? <PackerPage /> : <SalesPage />;
}
function SalesPage() {
  const app = useApp(); const p = person('sana'); const f = FLOW.sana; const q = person('nida'); const [tip, setTip] = useState(false);
  const end = pace(p.com); const gap = p.net - q.net; const was = run('sana')[13] - run('nida')[13];
  return (
    <Screen title="Your December" sub="1 to 16 December">
      <div className={app.wide ? 'w2' : 'stack'}>
        <div className="stack">
          <section className="card pe-earn">
            <small>Commission so far</small><Money v={com('sana')} size={app.wide ? 76 : 68} />
            <div className="pe-bar"><i style={{ width: `${(p.com / end) * 100}%` }} /></div>
            <p>On this pace it will be <b className="nw">Rs {fmt(end)}</b> on 31 December.</p>
            <Row title="How it is made up" sub="2% of every parcel delivered in December" to="commissions" />
            <Level lv={7} at={13420} next={15000} days={14} how="You get points for delivered orders, won carts and fast first answers." />
          </section>
          <section className="card card-b" style={{ paddingTop: 16 }}><div className="row g16"><Ring v={71} size={92}><span className="code" style={{ fontSize: 30 }}>214</span></Ring><span className="grow"><b className="t-lg b8">86 orders to your target</b><span className="muted" style={{ display: 'block' }}>300 in December. 6 a day is enough, you make 15.</span></span></div></section>
          <section className="card">
            <div className="card-h"><h2 className="h grow">You are first</h2><Link to="performance">The table</Link></div>
            <div className="pe-near"><span className="pe-no">1</span><Avatar name={p.name} size="s" /><b className="grow">You</b><Money v={p.net} size={24} /></div>
            <div className="pe-gap" style={{ height: 48 }}><i /><span>Rs <b>{fmt(gap)}</b> ahead of Nida, on Monday it was {fmt(Math.round(was / 100) * 100)}</span></div>
            <div className="pe-near"><span className="pe-no">2</span><Avatar name={q.name} size="s" /><b className="grow">{q.name}</b><Money v={q.net} size={24} /></div>
          </section>
        </div>
        <div className="stack">
          <Card title="What became of your orders"><Flow p={p} f={f} /></Card>
          <Card title="Why 24 came back"><div className="col g12">{[['Nobody at home', 11], ['Changed their mind', 8], ['Wrong size', 5]].map(([l, n]) => <div key={l}><div className="row between"><span className="b6">{l}</span><span className="code" style={{ fontSize: 21 }}>{n}</span></div><Meter v={(n / 24) * 100} /></div>)}</div></Card>
          {!tip && <Card ai title="One thing to try"><p className="pe-b">Customers in Multan sent back 5 of 19 parcels. Ask them for a second phone number before you confirm.</p><div className="pe-b"><Btn size="sm" onClick={() => { setTip(true); app.toast('You will be reminded on orders for Multan', { undo: () => setTip(false) }); }}>Remind me on Multan orders</Btn></div></Card>}
          <Card pad={false}><Row lead={<Trophy size={22} />} title="Contest: most kept sales" sub="You lead, 15 days left. A day off and Rs 10,000" to="contests" wrap /></Card>
        </div>
      </div>
    </Screen>
  );
}
function PackerPage() {
  const app = useApp(); const f = FLOOR.usman; const week = [['Wed', 38], ['Thu', 44], ['Fri', 37], ['Sat', 47], ['Mon', 45], ['Tue', 51], ['Today', 42]];
  return (
    <Screen title="Your work" sub="Usman T., packer">
      <div className={app.wide ? 'w2' : 'stack'}>
        <section className="card pe-earn"><small>Packed today</small><span className="hero">42</span><div className="pe-bar"><i style={{ width: '70%' }} /></div><p>18 are left. <b>No mistake</b> in December.</p><Row title="Back to packing" to="pack" /><Level lv={5} at={8640} next={10000} days={14} how="You get points for every parcel you pack, and lose 10 for a mistake." /></section>
        <div className="stack">
          <Figures cols={2} items={[{ label: 'Packed in December', value: fmt(f.n) }, { label: 'Earned for it', value: <Money v={com('usman')} size={30} />, sub: 'Rs 2 a parcel' }]} />
          <Card title="Your last 7 days"><div className="pe-wk">{week.map(([d, v], i) => <span key={d} className={i === 6 ? 'on' : ''}><b className="code">{v}</b><i style={{ height: v * 1.6 }} /><small>{d}</small></span>)}</div></Card>
          <Card pad={false}><Row lead={<Trophy size={22} />} title="Contest: fewest packing mistakes" sub="You lead with none, 15 days left. Rs 3,000" to="contests" wrap /></Card>
        </div>
      </div>
    </Screen>
  );
}

/* ------------------------------------------------- what a manager opens */
const ORD = {
  sana: [['61676', 'Ayesha K.', 4250, 0], ['61662', 'Maryam T.', 2450, 1], ['61640', 'Danish W.', 3850, 1]],
  nida: [['61669', 'Saima H.', 3200, 0], ['61655', 'Omer F.', 1900, 1], ['61611', 'Hira J.', 2730, 2]],
  hamza: [['61671', 'Kashif N.', 3200, 0], ['61618', 'Waqar B.', 5900, 2], ['61602', 'Nimra S.', 1690, 2]],
  rabia: [['61588', 'Anum G.', 1350, 1], ['61574', 'Shahid L.', 3850, 1], ['61561', 'Komal R.', 2450, 2]],
};
const ST = ['On the way', 'Delivered', 'Came back'];
export function PersonProfile() {
  const app = useApp(); const p = person(app.p.id) || person('sana');
  return p.net ? <SalesProfile key={p.id} p={p} /> : <FloorProfile p={p} />;
}
function SalesProfile({ p }) {
  const app = useApp(); const { id } = p; const f = FLOW[id]; const list = SALES.map((x) => x.id); const i = list.indexOf(id); const name = first(id);
  const [vs, setVs] = useState(list[i ? i - 1 : 1]); const [txt, setTxt] = useState('');
  const [notes, setNotes] = useState(id === 'hamza' ? [['9 Dec', 'Talked about returns from Multan. Will call before confirming.']] : []);
  const q = person(vs); const [city, n, of] = [...BACK[id]].sort((a, b) => b[1] / b[2] - a[1] / a[2])[0];
  const per = (v) => `${v} of 100`;
  const cmp = [['Kept sales', p.net, q.net, (v) => `Rs ${fmt(v)}`], ['Orders', p.orders, q.orders, fmt], ['Chats that buy', p.conv, q.conv, per], ['Come back', p.ret, q.ret, per, 1]];
  const add = () => { if (!txt.trim()) return; setNotes([['Today', txt.trim()], ...notes]); setTxt(''); app.toast('Kept. Only you see it'); };
  return (
    <Screen title={p.name} sub={`${p.role}, place ${i + 1} of 4`} actions={app.role === 'agent' ? null : <Btn size="sm" to="person" p={{ id }}>Edit</Btn>}>
      <div className={app.wide ? 'w21' : 'stack'}>
        <div className="stack">
          <section className="card card-b" style={{ paddingTop: 14 }}>
            <span className="muted b6">Kept sales in December</span><div className="row between"><Money v={p.net} size={app.wide ? 60 : 52} /><Move v={f.up} /></div>
            <p className="pe-say sm mt8">{i ? <>Rs {fmt(person(list[i - 1]).net - p.net)} behind {first(list[i - 1])}.</> : <>Rs {fmt(p.net - person('nida').net)} ahead of Nida.</>} Best day: Rs {fmt(Math.round(Math.max(...DAYS.map((_, d) => onDay(id, d + 1))) / 100) * 100)}.</p>
            <div className="mt12"><Lines h={app.wide ? 220 : 160} labels={DAYS} series={[{ name, c: 'var(--c1)', pts: run(id) }, { name: first(vs), c: 'var(--c-quiet)', pts: run(vs) }]} /></div>
          </section>
          <Card title={`${name} next to`} pad={false} link={<Pick label="Person" value={vs} onChange={setVs} options={list.filter((x) => x !== id).map((x) => ({ id: x, label: person(x).name }))} />}>
            <div className="pe-vs"><div className="hd"><b>{name}</b><span /><b>{first(vs)}</b></div>{cmp.map(([l, a, b, fm, low]) => { const win = low ? a < b : a > b; return <div key={l}><b className={cx('code', win && 'w')}>{fm(a)}</b><span>{l}</span><b className={cx('code', !win && 'w')}>{fm(b)}</b></div>; })}</div>
          </Card>
          <Card title="Latest orders" pad={false} link={<Link to="orders">All</Link>}>{ORD[id].map(([o, nm, v, st]) => <Row key={o} title={nm} sub={<><span className="code" style={{ fontSize: 17 }}>#{o}</span> {ST[st].toLowerCase()}</>} trail={<span className="row g8">{st === 2 && <Tag tone="stop">Back</Tag>}<Money v={v} size={22} /></span>} to="order" p={{ id: o }} />)}</Card>
        </div>
        <div className="stack">
          <Card title={`From ${p.orders} orders`}><Flow p={p} f={f} /></Card>
          <Card title="Where they come back from"><p className="pe-say sm">{n} of {of} parcels to <City c={city} size={22} /> came back.</p>
            <div className="pe-ct">{BACK[id].map(([c, a, b]) => <div key={c}><City c={c} size={24} /><Meter v={(a / b) * 200} /><span><b>{a}</b> of {b}</span></div>)}</div></Card>
          {app.role === 'owner' && <Card title="For your next talk" sub="Only you see this">
            <div className="row g8"><input className="pe-in grow" value={txt} onInput={(e) => setTxt(e.target.value)} placeholder={`What to ask ${name}`} aria-label="Note for the next talk" onKeyDown={(e) => e.key === 'Enter' && add()} /><Btn kind="ink" onClick={add} disabled={!txt.trim()}>Keep</Btn></div>
            {notes.map(([d, t]) => <div key={t} className="pe-note"><small>{d}</small>{t}</div>)}
          </Card>}
        </div>
      </div>
    </Screen>
  );
}
function FloorProfile({ p }) {
  const f = FLOOR[p.id]; const app = useApp(); const { id } = p;
  if (!f) return <Screen title={p.name} sub={p.role}><Card title="Not in the table"><p className="muted">There is no ranking for this job. Attendance and rights have their own pages.</p><div className="row g8 mt12 wrap"><Btn to="person-day" p={{ id, d: 16 }}>Attendance</Btn><Btn to="person" p={{ id }}>Rights and hours</Btn></div></Card></Screen>;
  const i = STORE.findIndex((x) => x.id === id); const up = STORE[i - 1];
  return (
    <Screen title={p.name} sub={`${p.role}, place ${i + 1} of ${STORE.length}`} actions={app.role === 'agent' ? null : <Btn size="sm" to="person" p={{ id }}>Edit</Btn>}>
      <div className={app.wide ? 'w2' : 'stack'}>
        <section className="card pe-earn"><small>Parcels {f.what} in December</small><span className="hero">{fmt(f.n)}</span><p style={{ paddingBottom: 16 }}>{f.bad ? <><b>{f.bad} {f.bad === 1 ? 'mistake' : 'mistakes'}</b>, one in {fmt(f.n / f.bad)} parcels.</> : <><b>No mistake</b> so far.</>}</p></section>
        <div className="stack"><Figures cols={2} items={[{ label: 'Points', value: fmt(p.pts), sub: up ? `${fmt(up.pts - p.pts)} behind ${first(up.id)}` : 'First in the warehouse' }, { label: 'On a working day', value: fmt(f.n / 14), sub: 'parcels' }]} />
          {f.bad > 2 ? <Note tone="wait">{id === 'tariq' ? 'All 4 were a wrong colour from shelf C2 and C4. The two look alike, a label on the shelf would help.' : '3 parcels went to a courier that does not serve the city.'}</Note> : <Note tone="go">Nothing to worry about here.</Note>}</div>
      </div>
    </Screen>
  );
}
