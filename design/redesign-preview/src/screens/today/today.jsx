/* The first screen. Each person sees the one thing that needs them first, then
   the rest of their day. Nothing here is a dead number: every line opens the
   place where you fix it. */
import { useState } from 'react';
import { Banknote, Bell, CalendarClock, CheckCheck, ChevronRight, CreditCard, FileText, Image, LogIn, LogOut, Mail, MapPin, MessageCircle, Package, Phone, Printer, Search, SendHorizontal, SlidersHorizontal, TrendingUp, Truck, Undo2, Upload, Users, Video, Warehouse } from 'lucide-react';
import { Avatar, Btn, Card, Channel, City, Code, Columns, Courier, Delta, Figures, IconBtn, Link, Meter, Money, N, Note, Ring, Row, Screen, Sheet, Split, Tag, Thumb, fmt, short, useApp, useShop, useTear } from '../../kit/index.jsx';
import { CITY, COURIERS, F, PEOPLE, PRODUCTS, TODAY, act, lane, nextChat, order, person, prod, staff, waiting } from '../../data/shop.js';
import { LANES, OrderSlip } from '../orders/board.jsx';
import { ago } from '../chats/chats.jsx';
import { useTarget } from '../ads/parts.jsx';
import { When } from '../ads/when.jsx';
import { DayTitle, LookSheet, daySales, useDash, useDay } from './look.jsx';
import { clock } from './clock.js';
import './today.css';

const Head = ({ children, sub, day, ...x }) => {
  const app = useApp();
  return <Screen title={app.wide ? 'Today' : undefined} root {...x} under={app.wide ? null : <header className="hd tdh"><div className="grow">{day || <><h1>{x.name || 'Today'}</h1><span className="t-sm muted">{sub || TODAY}</span></>}</div><Tools /></header>} actions={x.pick ? <>{x.pick}<Tools /></> : <Tools />}>{children}</Screen>;
};
function Tools() {
  return <><CheckIn /><IconBtn icon={Search} label="Search" to="search" /><IconBtn icon={Bell} label="Alerts" n={5} to="alerts" /></>;
}
/** Check in and out lives in the header for everyone who is on the clock. */
export function CheckIn() {
  const app = useApp();
  const s = useShop();
  const c = clock(app.me.id);
  if (app.role === 'owner' || !c) return null;
  return <button type="button" className="ckin" onClick={() => app.go('my-day')} aria-label={s.out ? 'Checked out' : `Checked in at ${c.in}, ${c.went}`}><span className={`dot ${s.out ? '' : 'go'}`} /><span className="code">{s.out ? 'Out' : c.went}</span></button>;
}

/* ------------------------------------------------------------------ parts */
/** A list of things that wait, most urgent first. [icon, n, text, sub, to, tone] */
export function Todo({ items, title = 'Waiting for you' }) {
  const app = useApp();
  return (
    <Card title={title} pad={false}>
      {items.filter((x) => x && x.n !== 0).map((x) => (
        <button type="button" key={x.t} className="li todo" onClick={() => app.go(x.to, x.p, { push: true })}>
          <span className={`todo-n ${x.tone || ''}`}>{x.n ?? <x.icon size={22} />}</span>
          <span className="grow"><span className="li-t" style={{ display: 'block' }}>{x.t}</span>{x.s && <span className="li-s" style={{ display: 'block' }}>{x.s}</span>}</span>
          <ChevronRight size={20} className="chev" />
        </button>
      ))}
    </Card>
  );
}
/** The five stops with today's counts. The same line as on Orders. */
export function Flow() {
  const app = useApp();
  const s = useShop();
  const id = (k) => (k === 'book' ? 'orders' : `orders-${k}`);
  return (
    <Card title="Parcels" link={<Link to="orders">Orders</Link>} pad={false}>
      <div className="flow">{LANES.map((l) => <button type="button" key={l.id} onClick={() => app.go(id(l.id))}><b>{lane(s, l.id)}</b><i /><span>{l.label}</span></button>)}</div>
      <button type="button" className="branch in" onClick={() => app.go('orders-problems')}><span className="grow">{lane(s, 'problem')} need help <span className="b5">· couriers ask about 12</span></span><ChevronRight size={20} /></button>
    </Card>
  );
}
/* Age is an order, not four different things: one colour, darker when older. */
export const AGE = ['color-mix(in srgb,var(--c1) 34%,var(--paper))', 'color-mix(in srgb,var(--c1) 64%,var(--paper))', 'var(--c1)', 'color-mix(in srgb,var(--c1) 42%,var(--ink))'];
function Cash() {
  return (
    <Card title="Cash with couriers" link={<Link to="courier-cash">See all</Link>}>
      <div className="row base between"><Money v={F.owed.total} size={42} /><span className="muted t-sm">{fmt(F.owed.parcels)} parcels</span></div>
      <div className="mt12 td-owed"><Split parts={F.owed.ages.map(([label, v], i) => ({ label, v, c: AGE[i] }))} /></div>
      <p className="mt12" style={{ fontSize: 15 }}>Leopards owes the oldest: Rs 133,000 for <b>64 days</b>.</p>
    </Card>
  );
}
function TeamCard() {
  const app = useApp();
  const n = (k) => staff.filter((p) => p.st === k).length;
  return (
    <Card title="Team" link={<Link to="team-today">Today</Link>}>
      <button type="button" className="col g12" style={{ width: '100%' }} onClick={() => app.go('team-today')}>
        <span className="avs">{staff.filter((p) => p.st === 'in' || p.st === 'late').map((p) => <span key={p.id} style={{ position: 'relative' }}><Avatar name={p.name} size="s" />{p.st === 'late' && <span className="dot wait" style={{ position: 'absolute', right: -2, top: -2, boxShadow: '0 0 0 2px var(--paper)' }} />}</span>)}</span>
        <span><b>{n('in') + n('late')} working</b>, {n('late')} came late, {n('leave')} on leave, {n('absent')} absent</span>
      </button>
    </Card>
  );
}
function Target() {
  const m = { ...F.month, target: useTarget() };
  const p = (m.net / m.target) * 100; const should = (m.day / m.days) * 100;
  return (
    <Card title={`${m.name} target`} link={<Link to="forecast">Forecast</Link>}>
      <div className="row base between"><span><Money v={m.net} size={34} sh /> <span className="muted">of Rs {short(m.target)}</span></span><b className={`code ${m.pace >= m.target ? 'c-go' : 'c-wait'}`} style={{ fontSize: 28 }}>{Math.round(p)}%</b></div>
      <div className="tgt mt8"><Meter v={p} tone="go" h={14} /><i style={{ left: `${should}%` }} /></div>
      <p className="mt12" style={{ fontSize: 15 }}>On pace for <b>Rs {short(m.pace)}</b>. Today should be at the mark.</p>
    </Card>
  );
}

/* ------------------------------------------------------------------ owner */
export function TodayOwner() {
  const app = useApp();
  const s = useShop();
  const id = useDay(); const t = daySales(id); const now = id === 'today'; const { hide } = useDash(); const see = (k) => !hide.includes(k);
  const right = ['flow', 'cash', 'target', 'ads', 'team'].some(see); const choose = <div className="c"><Link icon={SlidersHorizontal} onClick={() => app.open(<LookSheet />)}>Choose what you see</Link></div>;
  return (
    <Head day={<DayTitle />} pick={<When value={id} onChange={(v) => app.store.set({ homeDay: v })} />}>
      <div className={right ? 'w21' : 'stack'}>
        <div className="stack">
          <section className="card hero-c">
            <div className="row between"><span className="b6 muted">Net sales {t.name}</span><Link onClick={() => app.open(<SalesSheet t={t} />)}>How is this counted?</Link></div>
            <div className="hero"><small>Rs</small>{fmt(t.net)}</div>
            <p style={{ margin: '10px 0 12px', fontSize: 16.5 }}>{t.delta != null && <><Delta v={t.delta} /> <b>{t.delta < 0 ? 'under' : 'ahead of'} {t.vs}</b>, </>}from {fmt(t.orders)} orders.</p>
            <Columns key={id} data={t.bars} hi={t.hi} h={app.wide ? 190 : 122} was={t.was} ticks={t.ticks} />
          </section>
          {see('todo') && <Todo title={now ? undefined : 'Waiting for you now'} items={[
            { n: 12, tone: 'stop', t: 'Couriers want an answer', s: 'Oldest: 5 days, Fatima in Gujranwala', to: 'orders-problems' },
            { n: waiting(s), tone: 'wait', t: 'Customers wait for a reply', s: 'Longest: 1 h 41 min, on Messenger', to: 'chats' },
            { n: lane(s, 'book'), t: 'Orders are ready to book', s: 'Rs 168,400 to collect', to: 'orders' },
            s.statement !== 'applied' && { n: 1, t: 'Statement from TCS to check', s: '2 of 268 parcels do not match', to: 'statement' },
            { n: 4, tone: 'wait', t: 'Products run out this week', s: 'Canvas tote is already sold out', to: 'reorder' },
            { n: s.requests.length, t: 'Team requests', s: 'Nida, Tariq, Iqra', to: 'requests' },
          ]} />}
          {(app.wide || !right) && choose}
        </div>
        {right && <div className="stack">
          {see('flow') && <Flow />}
          {see('cash') && <Cash />}
          {see('target') && <Target />}
          {see('ads') && <Card title="Ads today" link={<Link to="ads">Ads</Link>}>
            <div className="row g20"><span><span className="muted t-sm b6">Spent</span><br /><Money v={F.ads.today} size={30} /></span><span><span className="muted t-sm b6">Back per rupee</span><br /><span className="code" style={{ fontSize: 30 }}>{F.ads.per}</span></span></div>
            <p className="mt8" style={{ fontSize: 15 }}>You earn money above <b>1.9</b>. One ad is under it: <b>Lamps, broad</b>.</p>
          </Card>}
          {see('team') && <TeamCard />}
          {!app.wide && choose}
        </div>}
      </div>
    </Head>
  );
}
export function SalesSheet({ t = daySales('today') }) {
  const line = (l, v, s, x) => <div className="row between" style={{ padding: '11px 0', boxShadow: '0 -1px 0 var(--line)' }}><span><b className={x ? 'b8' : 'b6'}>{l}</b>{s && <span className="t-sm muted" style={{ display: 'block' }}>{s}</span>}</span><Money v={v} size={x ? 30 : 22} /></div>;
  return (
    <Sheet title="How net sales is counted" sub={t.w.id === 'today' ? 'The same way on every page' : t.w.label}>
      <div>{t.lines.map(([l, v, s]) => line(l, v, s))}{line('Net sales', t.net, 'What you keep', 1)}</div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ agent */
export function TodayAgent() {
  const app = useApp();
  const s = useShop();
  const [st, tear] = useTear();
  const c = nextChat(s);
  const o = s.orders.find((x) => x.lane === 'confirm' && !x.cancel);
  const me = person('sana');
  const confirm = (w, x) => tear(x.id, () => { act.confirm(app.store, x.id, 'you'); app.toast(`#${x.id} confirmed`, { undo: () => act.move(app.store, x.id, 'confirm', { say: x.say, tone: x.tone }) }); });
  return (
    <Head name="Hi Sana" sub={TODAY}>
      <div className="w21">
        <div className="stack">
          <section className="card nx">
            <div className="row between" style={{ minHeight: 30 }}><b className="h">Answer next</b><span className={`wt ${c.wait >= 60 ? 'stop' : 'wait'}`}>waits {ago(c.wait)}</span></div>
            <button type="button" className="row g12 nx-c" onClick={() => app.go('chat', { id: c.id })}><Avatar name={c.name} ch={c.ch} /><span className="grow"><b className="b8 t-lg" style={{ display: 'block' }}>{c.name}</b><span className="cut2">{c.last}</span></span></button>
            <Btn kind="go" full icon={MessageCircle} to="chat" p={{ id: c.id }}>Open the chat</Btn>
            <div className="row between mt8"><span className="muted t-sm" style={{ fontSize: 15 }}>{waiting(s) - 1} more wait, 5 of them for you</span><Link to="chats">All chats</Link></div>
          </section>
          {o && <div className="stack"><div className="sec" style={{ padding: '4px 4px 0' }}><h2 className="h">Confirm these {lane(s, 'confirm')}</h2><Link to="orders-confirm">All</Link></div><OrderSlip o={o} st={st(o.id)} onAct={confirm} /></div>}
        </div>
        <div className="stack">
          <Card title="Your December" link={<Link to="my-performance">Details</Link>}>
            <div className="row g16"><Ring v={71} size={84}><span style={{ fontSize: 27 }}>71%</span></Ring><span className="grow"><b className="t-lg b8">214 of 300 orders</b><span className="muted" style={{ display: 'block' }}>to reach your target. 6 a day is enough.</span></span></div>
            <div className="row g20 mt16"><span><span className="muted t-sm b6">Kept sales</span><br /><Money v={me.net} size={28} /></span><span><span className="muted t-sm b6">Commission</span><br /><Money v={me.com} size={28} tone="go" /></span></div>
            <Row title="You are first this week" sub="Nida is Rs 14,400 behind you" to="my-performance" lead={<span className="av s" style={{ background: 'var(--ink)', color: 'var(--paper)' }}>1</span>} />
          </Card>
          <Card title="Left their cart" pad={false} link={<Link to="abandoned">14</Link>}>
            {[['Zoha A.', 'Khaddar throw, mug', 5000, '20 min'], ['Bilal Y.', 'Wooden blocks', 2750, '1 h']].map(([n, t, v, a]) => <Row key={n} lead={<Avatar name={n} ch="wa" />} title={n} sub={`${t} · ${a}`} trail={<Money v={v} size={22} />} to="abandoned" />)}
          </Card>
        </div>
      </div>
    </Head>
  );
}

/* ------------------------------------------------------------- order desk */
export function TodayDesk() {
  const app = useApp();
  const s = useShop();
  const [st, tear] = useTear();
  const list = s.orders.filter((x) => x.lane === 'confirm' && x.call).slice(0, 2);
  const confirm = (w, x) => tear(x.id, () => { act.confirm(app.store, x.id); app.toast(`#${x.id} confirmed`, { undo: () => act.move(app.store, x.id, 'confirm', { say: x.say, tone: x.tone }) }); });
  return (
    <Head name="Hi Bilal" sub={TODAY} foot={<Btn kind="go" full icon={Truck} to="orders">Book {lane(s, 'book')} orders</Btn>}>
      <div className="w21">
        <div className="stack">
          <Flow />
          <div className="sec" style={{ padding: '4px 4px 0' }}><h2 className="h">Call these first</h2><Link to="orders-confirm">All {lane(s, 'confirm')}</Link></div>
          {list.map((o) => <OrderSlip key={o.id} o={o} st={st(o.id)} onAct={confirm} />)}
        </div>
        <div className="stack">
          <Todo title="Then" items={[
            { n: 12, tone: 'stop', t: 'Answer the couriers', s: '8 Leopards, 3 Trax, 1 TCS', to: 'orders-problems' },
            { n: 6, tone: 'wait', t: 'Fix an address', s: 'No street or no area', to: 'orders-problems' },
            { n: 6, t: 'Open tickets', s: '1 is past its time', to: 'tickets' },
          ]} />
        </div>
      </div>
    </Head>
  );
}

/* --------------------------------------------------------------- dispatch */
export function TodayDispatch() {
  const app = useApp();
  const s = useShop();
  /* the ring is all three packers, only Usman packs in this story */
  const pack = ['usman', 'shazia', 'tariq'].map((id) => [person(id).name.split(' ')[0], id === 'usman' ? s.packed : person(id).packed]); const done = pack.reduce((a, [, v]) => a + v, 0);
  return (
    <Head name="Hi Adeel" sub={TODAY} foot={<Btn kind="go" full icon={FileText} to="dispatch">Make load sheets for {lane(s, 'dispatch')}</Btn>}>
      <div className="w21">
        <div className="stack">
          <section className="card" style={{ padding: 16 }}>
            <div className="row between"><b className="h">Next pickup</b><span className="wt wait">in 4 h 20 min</span></div>
            <div className="hero" style={{ fontSize: 74, margin: '6px 0 4px' }}>{lane(s, 'dispatch')}</div><p className="t-md">parcels are booked and wait for a load sheet</p>
            <div className="col g8 mt12">{[['leopards', 15], ['tcs', 11], ['postex', 8], ['trax', 3], ['mnp', 1]].map(([k, n]) => <div key={k} className="row g12"><Courier k={k} /><span className="grow"><Meter v={(n / 15) * 100} h={12} /></span><span className="code" style={{ fontSize: 23, width: 26, textAlign: 'right' }}>{n}</span></div>)}</div>
          </section>
          <Card title="Packing" link={<Link to="pack">Open</Link>}><div className="row g16"><Ring v={Math.round((done / (done + s.toPack)) * 100)} size={72}>{done}</Ring><span className="grow"><b className="t-lg b8">{done} packed, {s.toPack} left</b><span className="muted" style={{ display: 'block' }}>{pack.map((x) => x.join(' ')).join(', ')}</span></span></div></Card>
        </div>
        <div className="stack">
          <Todo title="Coming back" items={[{ n: 12, t: 'Returns are not scanned yet', s: '11 others are in since this morning', to: 'returns-scan' }, { n: 9, tone: 'stop', t: 'On the way back too long', s: 'Over 10 days, 6 with Leopards', to: 'returns' }, { n: 12, tone: 'stop', t: 'Couriers want an answer', to: 'orders-problems' }]} />
          <Card title="Sheets today" pad={false}>{s.sheets.slice(0, 3).map((x) => <Row key={x.id} lead={<Courier k={x.courier} />} title={`${x.n} parcels`} sub={x.at} to="dispatch" />)}</Card>
        </div>
      </div>
    </Head>
  );
}

/* ---------------------------------------------------------------- finance */
export function TodayFinance() {
  const app = useApp();
  const s = useShop();
  return (
    <Head name="Hi Farah" sub={TODAY} foot={<Btn kind="go" full icon={Upload} to="statement-upload">Upload a statement</Btn>}>
      <div className="w21">
        <div className="stack">
          <Card title="Check these" pad={false}>
            {s.statement !== 'applied' && <Row lead={<Courier k="tcs" />} title="8 to 14 Dec" wrap sub={<><b className="c-stop">2 of 268</b> do not match</>} trail={<Money v={1004200} size={23} />} to="statement" p={{ id: 'tcs' }} chev />}
            <Row lead={<Courier k="mnp" />} title="7 to 13 Dec" sub="All 44 match" trail={<Money v={171300} size={23} />} to="statement" p={{ id: 'mnp' }} chev />
            <Row lead={<span className="av"><CreditCard size={21} /></span>} title="Cards, 14 Dec" sub="All 9 match" trail={<Money v={84120} size={23} />} to="card-payouts" chev />
          </Card>
          <Card title="Paid short" link={<Link to="short-paid">All 7</Link>}>
            <div className="row base between"><Money v={F.short.total} size={42} tone="stop" /><span className="muted t-sm">7 parcels</span></div>
            <p className="mt8">Leopards paid Rs 21,400 too little on 3 parcels. Nobody has asked them yet.</p><div className="row g8 mt12"><Btn size="sm" grow to="short-paid">Open</Btn><Btn size="sm" grow icon={Mail} onClick={() => app.toast('Message to Leopards copied')}>Copy message</Btn></div>
          </Card>
        </div>
        <div className="stack"><Cash />
          <Card title="This month" pad={false}><Row title="Received from couriers" sub="1 to 16 December" trail={<Money v={5218400} size={23} />} to="statements" /><Row title="Received from cards" sub="1 to 16 December" trail={<Money v={612900} size={23} />} to="card-payouts" /><Row title="Bills to pay this week" sub="Rent, internet" trail={<Money v={146500} size={23} />} to="expenses" /></Card></div>
      </div>
    </Head>
  );
}

/* ---------------------------------------------------------------- content */
export function TodayContent() {
  const app = useApp();
  const card = (p, t, s, tag, tone) => <button type="button" key={t} className="cv" onClick={() => app.go('content-item')}><Thumb p={prod(p)} size={148} /><b className="cut">{t}</b><span className="t-sm muted cut">{s}</span><Tag tone={tone}>{tag}</Tag></button>;
  return (
    <Head name="Hi Zoya" sub={TODAY} foot={<Btn kind="go" full icon={Upload} to="content-item">Upload a photo or video</Btn>}>
      <div className="w21">
        <div className="stack">
          <div className="sec" style={{ padding: '4px 4px 0' }}><h2 className="h">Waits for your yes</h2><Link to="content">Board</Link></div>
          <div className="side">{card('shawl', 'Shawl, 4 ways to wear', 'Iqra · video 0:34', 'New', 'move')}{card('lamp', 'Lamp at night', 'Iqra · 3 photos', 'New', 'move')}{card('mug', 'Mug unboxing', 'Huma S. · video 0:21', 'Changed', 'wait')}</div>
          <Todo title="Today" items={[{ icon: Video, t: 'Shoot: kids pyjama, 5 looks', s: '14:00 · studio · Iqra is absent', to: 'content-item', tone: 'stop' }, { icon: CalendarClock, t: 'Reel goes out at 20:00', s: 'Instagram and Facebook', to: 'posts' }, { n: 2, t: 'Write a caption', s: 'For Thursday and Friday', to: 'posts' }]} />
        </div>
        <div className="stack">
          <Card title="People who got a parcel" pad={false} link={<Link to="pr">PR</Link>}>{[['Huma S.', '1 of 2 videos posted', 'Delivered 9 Dec', 50], ['Areej K.', 'No video yet', 'Delivered 2 Dec', 0], ['Maha T.', 'Parcel on the way', 'TCS, arrives today', null]].map(([n, t, s2, v]) => <Row key={n} lead={<Avatar name={n} ch="ig" />} title={n} sub={`${t} · ${s2}`} trail={v === 0 ? <Tag tone="wait">Ask</Tag> : undefined} to="pr-person" />)}</Card>
          <Card title="Best post this week"><div className="row g12"><Thumb p={prod('throw')} size={72} /><span className="grow"><b>Khaddar throw, slow zoom</b><span className="muted t-sm" style={{ display: 'block' }}>41,200 views · 18 orders came from it</span></span></div></Card>
        </div>
      </div>
    </Head>
  );
}
