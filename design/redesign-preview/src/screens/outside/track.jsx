/* Where is my parcel. `Track` answers any number and shows only the state.
   `TrackOrder` is the shop's own page for one order, opened from WhatsApp. */
import { useState } from 'react';
import { ArrowRight, CalendarDays, MapPin, MessageCircle, Phone, Search, X } from 'lucide-react';
import { Btn, City, Courier, Field, IconBtn, Money, Note, Options, Pic, Route, Sheet, Slip, fmt, useApp } from '../../kit/index.jsx';
import { CITY, COURIERS, due, order, prod } from '../../data/shop.js';
import { Scans } from '../orders/board.jsx';
import { Faq, Legal, Pub, States, Top, cx } from './frame.jsx';

/* ------------------------------------------------------------- one line */
const LABELS = ['Booked', 'Picked up', 'Moving', 'With rider', 'Delivered'];
/** The courier's side of the journey: five stops of its own. */
function Stops({ at, tone = 'move', back }) {
  const cells = [];
  LABELS.forEach((x, i) => {
    if (i) cells.push(<span key={`s${i}`} className={cx(i <= at && 'd', back && i > at && 'b')} />);
    cells.push(<i key={x} className={cx(i < at && 'd', i === at && 'now')} />);
  });
  return <div className="ou-stops"><div className={cx('route', at === 4 ? 'go' : tone, back && 'back')} role="img" aria-label={LABELS[at]}>{cells}</div><div className="route-l">{LABELS.map((x, i) => <span key={x} className={i > at ? 'off' : ''}><b>{i === 4 && back ? 'Going back' : x}</b></span>)}</div></div>;
}

/** What a parcel's state means for the person waiting. */
function reading(o) {
  const c = CITY[o.city]; const by = COURIERS[o.courier].name;
  if (o.lane === 'done') return { at: 4, t: 'Delivered', s: 'Handed over at the door.' };
  if (o.kind === 'back') return { at: 3, tone: 'stop', back: true, t: 'Going back to the shop', s: 'It was not accepted at the door. Ask the shop if you still want it.' };
  if (o.kind) return { at: 3, tone: 'wait', t: 'The rider could not hand it over', s: `Keep your phone on. ${by} usually tries once or twice more.` };
  if (o.ofd) return { at: 3, t: `With the rider in ${c}`, s: 'It comes today. Keep your phone near you, and the cash if you pay at the door.' };
  if (o.lane === 'dispatch') return { at: 0, t: 'Waiting for pickup', s: `The shop has packed it. ${by} picks it up next.` };
  return { at: 2, t: /road/.test(o.scan) ? `On the road to ${c}` : `Reached ${c}`, s: 'The next thing you will see here is the rider.' };
}

const MEANS = [
  ['Booked', 'The shop has made the label. The courier does not have the parcel yet.'],
  ['Picked up', 'The courier has it. The first scan can take up to 24 hours to appear.'],
  ['Moving', 'Between cities, or waiting in a courier office. Days without a scan are normal.'],
  ['With rider', 'It is on a bike or van near you, and comes today.'],
  ['Delivered', 'Somebody took it at the door.'],
];
const ASKED = [
  ['Why is nothing new here?', 'Couriers scan a parcel when it changes hands, not on the road. If nothing has changed for two working days, ask the shop you bought from.'],
  ['How long does it take?', 'Usually 1 to 2 working days inside one city, and 2 to 5 between cities.'],
  ['How much do I pay the rider?', 'The shop’s message has the amount. We do not show it here, because anybody with the number can open this page. Have it ready in cash.'],
  ['The rider came and I was out', 'Most couriers try once or twice more. Answer calls from numbers you do not know, or ask the shop to tell the courier when you are home.'],
  ['Why no name or address?', 'To protect you. A tracking number is printed on the outside of the parcel, so this page shows only where it is.'],
];
const SITES = ['leopards', 'tcs', 'postex', 'trax', 'mnp', 'rapidxpk'];

/* ------------------------------------------------------------ any parcel */
export function Track({ tn: first = '' }) {
  const app = useApp();
  const [v, set] = useState(first); const [asked, ask] = useState(first);
  const norm = (x) => x.replace(/[\s-]/g, '').toUpperCase();
  const o = asked && app.store.get().orders.find((x) => x.track && norm(x.track) === norm(asked));
  const look = (x) => { const n = norm(x); set(n); ask(n); };
  const go = <Btn kind={asked && norm(v) === norm(asked) ? 'soft' : 'go'} full={!app.wide} disabled={norm(v).length < 6} onClick={() => look(v)}>{norm(v).length < 6 ? 'Type the number' : 'Find my parcel'}</Btn>;
  const same = o && norm(v) === norm(asked);
  return (
    <Pub className="ou-trk" top={<Top night>{app.wide && <Btn size="sm" kind="quiet" to="landing">For shops</Btn>}</Top>}
      foot={!app.wide && (same ? <Btn full icon={Search} onClick={() => { set(''); ask(''); }}>Find another parcel</Btn> : go)}>
      <div className="ou-find"><div className="ou-w">
        <h1>{o ? 'Your parcel' : 'Where is my parcel?'}</h1>
        {!o && <p>Type the tracking number from the shop’s message or from the label. Any of {Object.keys(COURIERS).length} couriers.</p>}
        <form onSubmit={(e) => { e.preventDefault(); if (norm(v).length >= 6) look(v); }}>
          <label><span className="ou-hide">Tracking number</span><input value={v} placeholder="Tracking number" autoComplete="off" spellCheck={false} onInput={(e) => set(e.target.value)} /></label>
          {v && <button type="button" className="ib" aria-label="Clear" onClick={() => { set(''); ask(''); }}><X size={24} /></button>}
          {app.wide && go}
        </form>
      </div></div>
      <div className="ou-w ou-cols">
        <div className="stack">
          {o ? <Found o={o} /> : asked ? <Missing n={asked} again={look} /> : <Where look={look} />}
          <Ad />
        </div>
        <div>
          <section className="ou-means"><h2>What each word means</h2><ol>{MEANS.map(([t, s], i) => <li key={t} className={cx(o && i === reading(o).at && 'now')}><b>{t}{o && i === reading(o).at && <em>Yours is here</em>}</b><p>{s}</p></li>)}
            <li className="out"><b>Could not deliver</b><p>Nobody was home, or the phone was off. The rider usually comes again.</p></li><li className="out"><b>Going back</b><p>The parcel returns to the shop. Ask them for a new delivery.</p></li></ol></section>
        </div>
      </div>
      <div className="ou-w ou-trk-q"><h2>Good to know</h2><Faq items={ASKED} start={-1} />
        <button type="button" className="ou-own" onClick={() => app.go('landing')}><span className="grow"><b>Do you run an online shop?</b><span>Give your customers a page like this with your own name on it.</span></span><ArrowRight size={22} /></button></div>
      <Legal here="track" />
    </Pub>
  );
}

function Found({ o }) {
  const app = useApp(); const r = reading(o);
  return (
    <section className="ou-found">
      <h2 className={cx(r.tone === 'stop' && 'c-stop', r.tone === 'wait' && 'c-wait')}>{r.t}</h2>
      <p>{r.s}</p>
      <Stops {...r} />
      <div className="ou-from"><Courier k={o.courier} big /><span className="grow"><b className="code">{o.track}</b><span className="t-sm muted">Sent by {o.shop === 'kids' ? 'Meher Kids' : 'Meher Lane'}</span></span></div>
      <Scans o={o} />
      <Btn size="sm" onClick={() => app.note(`${COURIERS[o.courier].name} website`)}>See it on the {COURIERS[o.courier].name} site</Btn>
    </section>
  );
}
function Missing({ n, again }) {
  const app = useApp();
  return (
    <section className="ou-found">
      <h2>We do not know this number</h2>
      <p><b className="code" style={{ fontSize: 20 }}>{n}</b> was not sent with CodesApp, or one character is wrong. Check it against the label, or ask the courier directly:</p>
      <div className="ou-sites">{SITES.map((k) => <button type="button" key={k} aria-label={`Open ${COURIERS[k].name}`} onClick={() => app.note(`${COURIERS[k].name} website`)}><Courier k={k} big /></button>)}</div>
      <button type="button" className="lk" style={{ alignSelf: 'flex-start', marginLeft: -10 }} onClick={() => again('779014461907')}>Try a sample number</button>
    </section>
  );
}
/** Where the number is printed: a label with the place marked. */
function Where({ look }) {
  return (
    <section className="ou-found">
      <h2>Where do I find it?</h2>
      <p>In the WhatsApp message or SMS from the shop, or under the lines on the label.</p>
      <div className="ou-label" aria-hidden="true"><i /><i /><i className="s" /><svg viewBox="0 0 100 18" preserveAspectRatio="none">{[2, 5, 9, 11, 16, 19, 24, 26, 31, 35, 37, 42, 47, 49, 54, 58, 61, 66, 68, 73, 77, 80, 85, 88, 92, 95].map((x, i) => <rect key={x} x={x} y="0" width={i % 3 ? 1.1 : 2.2} height="18" fill="currentColor" />)}</svg><b className="code">779014461907</b></div>
      <button type="button" className="lk" style={{ alignSelf: 'flex-start', marginLeft: -10 }} onClick={() => look('779014461907')}>Try this sample number</button>
    </section>
  );
}
const Ad = () => <div className="ou-ad">Space for one advertisement. A shop can have it switched off for its parcels.</div>;

/* --------------------------------------------------------- one order */
/** Rs 4,100 is easier to prepare as "four 1,000 notes and one 100". */
const NUM = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
function notes(v) {
  const out = []; let r = v;
  [5000, 1000, 500, 100, 50].forEach((n) => { const k = Math.floor(r / n); if (k) { out.push(`${NUM[k] || k} ${fmt(n)}`); r -= k * n; } });
  return r ? null : out.join(', ').replace(/, ([^,]*)$/, ' and $1');
}
const VIEW = {
  today: { h: 'Arrives today', s: 'The rider left the Karachi office at 9:40.', at: 3, times: ['Mon 14:20', 'Mon 14:31', 'Mon 15:58', 'Today', ''] },
  way: { h: 'Arrives tomorrow', s: 'It left Lahore last night. Usually 1 day on the road.', at: 3, times: ['Mon 14:20', 'Mon 14:31', 'Mon 15:58', 'Mon 17:05', ''] },
  tried: { h: 'We missed you', s: 'The rider called at 11:50 and nobody picked up. He comes again tomorrow.', at: 3, tone: 'wait', times: ['Mon', 'Mon', 'Mon', 'Today', ''] },
  done: { h: 'Delivered', s: 'Today at 12:05. Thank you for shopping with us.', at: 4, times: ['Mon', 'Mon', 'Mon', 'Mon', 'Today'] },
  back: { h: 'On its way back', s: 'It could not be handed over, so it returns to us. Still want it? Write to us.', at: 3, tone: 'stop', back: true, times: ['Mon', 'Mon', 'Mon', 'Wed', ''] },
};
const MORE_SCANS = {
  way: [['Left the hub', 'Lahore · Mon 22:30'], ['Picked up', 'Lahore · Mon 17:05'], ['Booked', 'Meher Lane · Mon 15:58']],
  tried: [['Nobody picked up the phone', 'Karachi · Today 11:50'], ['Out for delivery', 'Karachi · Today 09:40'], ['Arrived', 'Karachi · Today 05:12'], ['Picked up', 'Lahore · Mon 17:05']],
  done: [['Delivered', 'Karachi · Today 12:05'], ['Out for delivery', 'Karachi · Today 09:40'], ['Arrived', 'Karachi · Today 05:12'], ['Picked up', 'Lahore · Mon 17:05']],
  back: [['Going back to the shop', 'Karachi · Today 12:20'], ['Refused at the door', 'Karachi · Today 11:50'], ['Arrived', 'Karachi · Today 05:12'], ['Picked up', 'Lahore · Mon 17:05']],
};

function DaySheet({ onSend }) {
  const app = useApp();
  const [v, set] = useState('fri'); const [say, setSay] = useState('');
  const days = [['thu', 'Tomorrow, Thursday 17'], ['fri', 'Friday 18'], ['sat', 'Saturday 19'], ['near', 'Today, but give it to somebody else']];
  return (
    <Sheet title="Which day suits you?" foot={<Btn kind="go" grow icon={MessageCircle} onClick={() => { app.close(); onSend(v, say); }}>Send to Meher Lane</Btn>}>
      <Options value={v} onChange={set} options={days.map(([id, label]) => ({ id, label }))} />
      <Field label={v === 'near' ? 'Who takes it?' : 'Anything else? (optional)'} value={say} onChange={setSay} placeholder={v === 'near' ? 'My neighbour in 13B, first floor' : 'After 5 in the evening'} />
      <p className="t-sm muted">This goes to the shop as a WhatsApp message, and they tell TCS. The rider is already out, so today’s visit may still happen.</p>
    </Sheet>
  );
}

export function TrackOrder({ id = '61598', state = 'today' }) {
  const app = useApp();
  const o = order(app.store.get(), id) || order(app.store.get(), '61598');
  const [st, set] = useState(state); const [wish, setWish] = useState(null);
  const states = <States value={st} onChange={set} items={[['today', 'Today'], ['way', 'On the road'], ['tried', 'Rider came'], ['done', 'Delivered'], ['back', 'Coming back'], ['bad', 'Old link']]} />;
  const chat = () => app.toast(`WhatsApp opens: “Hi, I have a question about my order #${o.id}”`);
  const top = (
    <header className="ou-shop"><span className="ou-shop-m" aria-hidden="true">ML</span><b className="grow">Meher Lane</b>
      <IconBtn icon={Phone} label="Call Meher Lane" onClick={() => app.toast('Calling Meher Lane')} />{app.wide && <Btn size="sm" icon={MessageCircle} onClick={chat}>Chat on WhatsApp</Btn>}</header>
  );
  if (st === 'bad') return (
    <Pub className="ou-ord" top={top} foot={!app.wide && <Btn kind="go" full icon={MessageCircle} onClick={chat}>Ask Meher Lane</Btn>}>
      <div className="ou-w ou-ord-in"><div className="ou-big"><h1>This link does not open an order</h1><p>It may be old, or a part of it is missing. Open it again from the WhatsApp message, or ask us.</p>
        <div className="mt16"><Btn to="track">Track with a number instead</Btn></div></div></div>{states}
    </Pub>
  );
  const v = VIEW[st]; const cash = due(o); const c = COURIERS[o.courier];
  const pay = notes(cash);
  const day = { thu: 'tomorrow', fri: 'Friday', sat: 'Saturday', near: 'somebody else to take it' }[wish];
  const change = () => app.open(<DaySheet onSend={(d) => { setWish(d); app.toast('Sent to Meher Lane on WhatsApp', { undo: () => setWish(null) }); }} />);
  const acts = (
    <div className="row g12">{st !== 'done' && st !== 'back' && <Btn grow={!app.wide} icon={CalendarDays} onClick={change}>Change the day</Btn>}<Btn kind="go" grow={!app.wide} icon={MessageCircle} onClick={chat}>{st === 'done' ? 'Something wrong? Tell us' : st === 'back' ? 'Send it again, please' : 'Chat with us'}</Btn></div>
  );
  const stub = st === 'done' ? <span className="ou-cash"><span className="grow"><b>Paid in cash</b><span>Nothing left to pay</span></span><Money v={cash} size={40} tone="go" /></span>
    : st === 'back' ? <span className="ou-cash"><span className="grow"><b>Nothing to pay</b><span>You only pay when you take the parcel</span></span></span>
      : cash ? <span className="ou-cash"><span className="grow"><b>Have ready in cash</b>{pay && <span>{pay[0].toUpperCase() + pay.slice(1)}</span>}</span><Money v={cash} size={50} /></span>
        : <span className="ou-cash"><span className="grow"><b>Already paid</b><span>Nothing to give the rider</span></span></span>;
  return (
    <Pub className="ou-ord" top={top} foot={!app.wide && acts}>
      <div className="ou-w ou-ord-in">
        <div className="ou-big"><h1 className={cx(v.tone && `c-${v.tone}`)}>{v.h}</h1><p>{v.s}</p>
          {wish && <Note tone="move" action={<button type="button" className="lk" style={{ marginLeft: -10 }} onClick={() => setWish(null)}>Take it back</button>}><b>You asked for {day}.</b> Meher Lane answers on WhatsApp.</Note>}
          {app.wide && <div style={{ marginTop: 24 }}>{acts}</div>}</div>
        <div className="ou-pass"><Slip stub={stub} tone={v.tone}>
          <span className="row between"><span className="t-sm muted">Order</span><b className="code" style={{ fontSize: 22 }}>#{o.id}</b></span>
          <span className="ou-fly"><City c="LHE" size={app.w < 380 ? 60 : 68} /><span className="ou-way"><Courier k={o.courier} big /></span><City c={o.city} size={app.w < 380 ? 60 : 68} /></span>
          <span className="row between t-sm muted"><span>Lahore</span><span>{CITY[o.city]}</span></span>
          <Route at={v.at} tone={v.tone || 'move'} back={v.back} labels times={app.wide || app.w > 380 ? v.times : []} style={{ marginTop: 18 }} />
        </Slip></div>
        <section className="ou-box"><h2>In the parcel</h2>{o.items.map(([p, q]) => { const x = prod(p); return <div key={p} className="row g16"><span style={{ width: 92, flex: 'none' }}><Pic p={x} ratio="1/1" round={6} /></span><span className="grow"><b>{x.title}</b><span className="muted" style={{ display: 'block' }}>{x.variant}, {q} {q > 1 ? 'pieces' : 'piece'}</span></span></div>; })}
          <dl><div><dt>Items</dt><dd>{fmt(o.sub)}</dd></div>{o.off > 0 && <div><dt>Discount</dt><dd>−{fmt(o.off)}</dd></div>}<div><dt>Delivery</dt><dd>{o.ship ? fmt(o.ship) : 'Free'}</dd></div><div className="t"><dt>Total</dt><dd>Rs {fmt(o.total)}</dd></div></dl></section>
        <section className="ou-see"><h2>Where it has been</h2>{MORE_SCANS[st] ? <ol className="scans">{MORE_SCANS[st].map(([t, s], i) => <li key={t} className={i ? '' : 'now'} style={!i && v.tone ? { '--c': `var(--${v.tone})` } : null}><b>{t}</b><span>{s}</span></li>)}</ol> : <Scans o={o} />}
          <button type="button" className="lk" style={{ marginLeft: -10 }} onClick={() => app.note(`${c.name} website`)}>{o.track} on the {c.name} site</button></section>
        <section className="ou-to"><h2>Going to</h2><div className="row top g12"><MapPin size={22} style={{ marginTop: 2 }} /><span className="grow"><b>{o.name}</b><span style={{ display: 'block' }}>{o.area}, {CITY[o.city]}</span><span className="muted">{o.phone}</span></span></div>
          {st !== 'done' && st !== 'back' && <button type="button" className="lk" style={{ marginLeft: -10 }} onClick={() => app.toast('WhatsApp opens: “The address on my order is not right”')}>Not right? Tell us now</button>}</section>
      </div>
      <div className="ou-w"><Ad /></div>
      {states}
      <button type="button" className="ou-by" onClick={() => app.go('landing')}>This page is made with CodesApp</button>
    </Pub>
  );
}
