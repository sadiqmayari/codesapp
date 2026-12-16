/* The business itself: name and clock, tracking page, points, ticket promises. */
import { useState } from 'react';
import { Camera, Check, Copy as CopyI, ExternalLink, Handshake, Share2 } from 'lucide-react';
import { Avatar, Btn, Card, Choose, Courier, Field, IconBtn, Link, Meter, Money, Note, Route, Row, Seg, Slider, Stepper, Tag, Thumb, Toggle, WaBubble, fmt, useApp } from '../../kit/index.jsx';
import { PEOPLE, prod } from '../../data/shop.js';
import { fill } from '../marketing/data.js';
import { Mini, Page, Say, Val, useDraft } from './bits.jsx';

/* ------------------------------------------------------------ business */
const ZONES = [{ id: 'khi', label: 'Karachi', sub: 'Now 12:40' }, { id: 'dxb', label: 'Dubai', sub: 'Now 11:40' }, { id: 'lon', label: 'London', sub: 'Now 7:40' }, { id: 'ruh', label: 'Riyadh', sub: 'Now 10:40' }];
export function Business() {
  const app = useApp(); const d = useDraft({ name: 'Meher Lane', zone: 'khi', cur: 'pkr', lang: 'mix' });
  const [move, setMove] = useState('full'); const [ag, setAg] = useState(true); const [logo, setLogo] = useState(true);
  const z = ZONES.find((x) => x.id === d.v.zone);
  return (
    <Page title="Business" sub="What the whole team sees" foot={d.bar}>
      <Say t={`It is ${z.sub.slice(4)} in ${z.label}, Wednesday 16 December.`} s="Every report, every shift and every message follows this clock." />
      <Card title="Name and logo">
        <div className="su-brand"><button type="button" className="su-logo" aria-label="Change the logo" onClick={() => { setLogo(true); app.note('Pick a picture'); }}>{logo ? 'ML' : <Camera size={24} />}</button><div className="grow"><Field label="Name of the business" value={d.v.name} onChange={(name) => d.set({ name })} /></div></div>
        <div className="row mt8 between wrap"><span className="t-sm muted">On parcel labels, invoices and the tracking page</span>{logo && <Link onClick={() => { setLogo(false); app.toast('Logo removed', { undo: () => setLogo(true) }); }}>Remove logo</Link>}</div>
      </Card>
      <Card title="Clock, money, language"><div className="su-form">
        <Choose label="City of your clock" value={d.v.zone} onChange={(zone) => d.set({ zone })} options={ZONES} />
        <Choose label="Money" value={d.v.cur} onChange={(cur) => d.set({ cur })} options={[{ id: 'pkr', label: 'Rupees (Rs)' }, { id: 'aed', label: 'Dirhams (AED)' }, { id: 'gbp', label: 'Pounds (£)' }]} hint="Old orders keep the money they were placed in" />
        <div className="full"><Choose label="Language with customers" value={d.v.lang} onChange={(lang) => d.set({ lang })} options={[{ id: 'mix', label: 'The way the customer writes', sub: 'English, Urdu or Roman Urdu' }, { id: 'en', label: 'English' }, { id: 'ur', label: 'اردو', sub: 'Urdu' }, { id: 'ro', label: 'Roman Urdu' }]} hint="For messages that go out by themselves and for the AI assistant" /></div>
      </div></Card>
      <Card title="Movement on the screen" sub="For everybody, each person may choose less"><Seg value={move} onChange={(v) => { setMove(v); app.toast('Changed for the team'); }} items={[{ id: 'full', label: 'All of it' }, { id: 'less', label: 'Less' }, { id: 'off', label: 'None' }]} /></Card>
      <Card title="Your agency" pad={false}>
        <Toggle lead={<Handshake size={22} />} title="Northbound Studio may open your shop" sub={ag ? 'Last here: Mon 14 Dec, 11:05, changed two ads' : 'They see nothing'} on={ag} set={(v) => { setAg(v); app.toast(v ? 'They can open your shop again' : 'Closed for them', { undo: () => setAg(!v) }); }} />
        <p className="t-sm muted su-tail">They help with chats, orders and ads. They can never touch your plan, your team or a password. Each visit is written down.</p>
      </Card>
    </Page>
  );
}

/* ------------------------------------------------------ tracking page */
const INKS = [['c1', 'Sea'], ['c2', 'Amber'], ['c3', 'Violet'], ['c4', 'Rose'], ['c5', 'Olive'], ['ink', 'Night']];
const kOf = (k) => (k === 'ink' ? 'var(--night)' : `color-mix(in srgb,var(--${k}) 58%,#0E1A2B)`);
const SHOWS = [['items', 'What is inside', 'Picture and name of each product'], ['pay', 'What to pay the rider'], ['scans', 'Every scan of the courier', 'Off: only the five big steps'], ['help', 'Button to write to you'], ['more', 'Two products they may like', 'They stand under the parcel']];
export function Tracking() {
  const app = useApp(); const d = useDraft({ link: 'meher-lane', k: 'c1', hi: 'Your parcel is on its way' });
  const [on, setOn] = useState({ items: true, pay: true, scans: true, help: true, more: false });
  const ok = /^[a-z0-9-]{3,30}$/.test(d.v.link); const k = { '--k': kOf(d.v.k) };
  const view = (
    <Mini label="The tracking page as your customer sees it">
      <div className="su-tp" style={k}>
        <header><span className="su-logo s">ML</span>Meher Lane</header>
        <div><h3>{d.v.hi || 'Your parcel'}</h3><Route at={3} /><p className="mt8"><b>Arrives today</b><br /><span className="muted">Order #61598, Karachi</span></p></div>
        {on.items && <div className="row g8"><Thumb p={prod('throw')} size={34} /><span className="grow">Khaddar throw</span><b>1</b></div>}
        {on.pay && <div className="row between"><span>Keep ready</span><Money v={4100} size={20} /></div>}
        {on.scans ? <div className="row g8"><Courier k="tcs" /><span className="grow">Out for delivery, Karachi<br /><span className="muted">Today 9:12</span></span></div> : null}
        {on.more && <div className="row g8"><Thumb p={prod('shawl')} size={46} /><Thumb p={prod('cushion')} size={46} /><span className="muted">You may like these</span></div>}
        {on.help && <span className="b">Write to us</span>}
      </div>
    </Mini>
  );
  return (
    <Page title="Tracking page" sub="What customers see of a parcel" aside={view} foot={d.dirty && !ok ? <Btn full disabled>The link needs 3 letters or more</Btn> : d.bar}
      actions={<IconBtn icon={ExternalLink} label="Open the page" to="track-order" />}>
      <Say t="3 of 4 customers look at this page." s="They ask less, and 1 in 12 writes to you from here." />
      {!app.wide && view}
      <Card title="What it shows" pad={false}>{SHOWS.map(([id, t, s]) => <Toggle key={id} title={t} sub={s} on={on[id]} set={(v) => setOn((o) => ({ ...o, [id]: v }))} />)}</Card>
      <Card title="Colour and first line">
        <div className="su-sw" role="radiogroup" aria-label="Colour">{INKS.map(([c, l]) => <button type="button" key={c} role="radio" aria-checked={d.v.k === c} aria-label={l} style={{ '--k': kOf(c) }} onClick={() => d.set({ k: c })}>{d.v.k === c && <Check size={20} strokeWidth={3.4} />}</button>)}</div>
        <div className="mt16"><Field label="First line" value={d.v.hi} onChange={(hi) => d.set({ hi })} /></div>
      </Card>
      <Card title="Link">
        <Field label="Name in the link" value={d.v.link} onChange={(link) => d.set({ link: link.toLowerCase().replace(/\s+/g, '-') })} lead={<span className="muted">track /</span>} trail={ok ? <Tag tone="go" icon={Check}>{d.v.link === d.saved.link ? 'Yours' : 'Free'}</Tag> : null} hint={d.v.link !== d.saved.link ? 'Links you sent before stop working when you save this' : 'Each customer gets the link with a secret ending, so nobody sees the order of another'} />
        <div className="row mt12"><Btn size="sm" icon={CopyI} onClick={() => app.toast('Link copied')}>Copy</Btn><Btn size="sm" icon={Share2} onClick={() => app.note('Sharing')}>Share</Btn></div>
      </Card>
    </Page>
  );
}

/* ------------------------------------------------- points and prizes */
/* what each did from 1 to 16 December. With the prices below it adds up to the points on every other page. */
const SALES_P = [['made', 'An order made', 'They typed it or the customer said yes'], ['del', 'The parcel arrived', 'On top of the order'], ['yes', 'A yes from a customer', 'For orders of the website'], ['cart', 'A left cart saved'], ['fast', 'A day of fast answers']];
const STORE_P = [['pack', 'A parcel packed', 'Scanned at the pack table'], ['ret', 'A return scanned'], ['clean', 'A day without a mistake']];
const DID = { sana: { made: 214, del: 148, yes: 236, cart: 34, fast: 10 }, nida: { made: 181, del: 121, yes: 163, cart: 24, fast: 10 }, hamza: { made: 172, del: 112, yes: 151, cart: 20, fast: 9 }, rabia: { made: 126, del: 82, yes: 94, cart: 12, fast: 6 },
  usman: { pack: 575, ret: 50, clean: 14 }, shazia: { pack: 542, ret: 46, clean: 14 }, tariq: { pack: 470, ret: 30, clean: 11 } };
const TEAMS = { sales: [SALES_P, ['sana', 'nida', 'hamza', 'rabia']], store: [STORE_P, ['usman', 'shazia', 'tariq']] };
const BADGES = [['Top seller', 'Most net sales in a month', 'Sana'], ['Fast hands', '40 parcels packed in one day', 'Usman'], ['Nothing back', 'Under 8 of 100 parcels come back', 'Nobody yet'], ['Cart saver', '25 carts in a month', 'Sana']];
export function Competition() {
  const app = useApp(); const [team, setTeam] = useState('sales');
  const d = useDraft({ made: 3, del: 4, yes: 1, cart: 5, fast: 20, pack: 2, ret: 1, clean: 20, quick: 5, slow: 30 });
  const [see, setSee] = useState({ on: true, net: true, com: false });
  const [list, who] = TEAMS[team]; const pts = (id, v) => list.reduce((a, [k]) => a + (DID[id][k] || 0) * v[k], 0);
  const rank = who.map((id) => ({ id, name: PEOPLE.find((p) => p.id === id).name, n: pts(id, d.v), o: pts(id, d.saved) })).sort((a, b) => b.n - a.n); const max = rank[0].n || 1;
  const flip = (k, t) => (v) => { setSee((o) => ({ ...o, [k]: v })); app.toast(v ? t[0] : t[1], { undo: () => setSee((o) => ({ ...o, [k]: !v })) }); };
  const board = <Card title="December with these points" sub={d.dirty ? 'Changes when you save' : 'As it is now'}><div className="su-board">{rank.map((p, i) => <div key={p.id}><div className="r1"><span className="code" style={{ fontSize: 21, width: 18 }}>{i + 1}</span><b>{p.name}</b>{p.n !== p.o && <span className="t-sm muted">{p.n > p.o ? '+' : '−'}{fmt(p.n - p.o)}</span>}<span className="code" style={{ fontSize: 23 }}>{fmt(p.n)}</span></div><Meter v={(p.n / max) * 100} /></div>)}</div></Card>;
  return (
    <Page title="Points and prizes" sub="How the ranking counts" foot={d.bar} aside={see.on ? board : null}>
      <Card pad={false}><Toggle title="The team sees a ranking" sub={see.on ? 'On the Performance page, new every minute' : 'Only you see the numbers'} on={see.on} set={flip('on', ['Ranking is on', 'Ranking is off'])} /></Card>
      {see.on && <>
        <Seg value={team} onChange={setTeam} items={[{ id: 'sales', label: 'Sales' }, { id: 'store', label: 'Warehouse' }]} />
        <Card className="su-prices" title="What earns points" pad={false}>{list.map(([k, t, s]) => <div className="li" key={k}><span className="grow"><span className="li-t" style={{ display: 'block' }}>{t}</span>{s && <span className="li-s" style={{ display: 'block' }}>{s}</span>}</span><Stepper v={d.v[k]} set={(v) => d.set({ [k]: v })} max={50} /></div>)}
          {team === 'sales' && <p className="su-sent in">A day is fast when answers take under <Val t="Fast means under" v={d.v.quick} isNew={d.v.quick !== d.saved.quick} set={(quick) => d.set({ quick })} options={[2, 5, 10].map((n) => ({ id: n, label: `${n} min` }))} dot="," /> and earns nothing over <Val t="No points over" v={d.v.slow} isNew={d.v.slow !== d.saved.slow} set={(slow) => d.set({ slow })} options={[15, 30, 60].map((n) => ({ id: n, label: `${n} min` }))} dot="." /></p>}
        </Card>
        {!app.wide && board}
        <Card title="What colleagues see of each other" pad={false}>
          <Toggle title="Sales in rupees" sub={see.net ? 'Nida sees that Sana sold Rs 862,300' : 'Only points and places'} on={see.net} set={flip('net', ['Sales are visible', 'Sales are hidden'])} />
          <Toggle title="Commission" sub={see.com ? 'Nida sees that Sana earned Rs 18,460' : 'Everybody sees only their own'} on={see.com} set={flip('com', ['Commission is visible', 'Commission is hidden'])} />
        </Card>
        <Card title="Badges" pad={false}>{BADGES.map(([t, s, w]) => <Row key={t} still title={t} sub={s} trail={<span className="t-sm muted nw">{w}</span>} />)}</Card>
        <div className="row wrap"><Link to="contests">Contests and targets</Link><Link to="performance">Open the ranking</Link></div>
      </>}
    </Page>
  );
}

/* ------------------------------------------------------------- tickets */
const TM = {
  open: { l: 'Ticket opened', t: 'Salam {First name}, we got it. Your ticket is {Ticket}. You hear from us in {Hours}.', blanks: ['First name', 'Ticket', 'Hours'] },
  miss: { l: 'Missing item sent', t: 'Sorry about that, {First name}. The missing item left today with {Courier}. Nothing to pay.', blanks: ['First name', 'Courier', 'Ticket', 'Order'] },
  swap: { l: 'Exchange sent', t: 'The new one left today with {Courier}. Please give the old one to the rider.', blanks: ['First name', 'Courier', 'Ticket', 'Order'] },
};
const hrs = (l) => l.map((h) => ({ id: h, label: `${h} h` }));
export function Tickets() {
  const app = useApp(); const [k, setK] = useState('open'); const [tell, setTell] = useState(true);
  const d = useDraft({ normal: 48, urgent: 24, close: 5, open: TM.open.t, miss: TM.miss.t, swap: TM.swap.t });
  const V = (key, t, options, dot) => <Val t={t} v={d.v[key]} isNew={d.v[key] !== d.saved[key]} set={(x) => d.set({ [key]: x })} options={options} dot={dot} />;
  const x = { Ticket: '#T1043', Hours: `${d.v.normal} hours`, Courier: 'TCS' };
  const bub = <WaBubble body={fill(d.v[k], x)} />;
  return (
    <Page title="Tickets" sub="Promises to customers" foot={d.bar} aside={<Card title="On the customer’s phone" pad={false}>{bub}</Card>}>
      <Say t={`You promise an answer in ${d.v.normal} hours.`} s="In December you kept it for 31 of 34 tickets. Half were answered in 5 hours." />
      <Card title="The promise">
        <p className="su-sent">A ticket is late after {V('normal', 'Late after', hrs([12, 24, 48, 72]), ',')} an urgent one after {V('urgent', 'Urgent: late after', hrs([4, 12, 24, 48]), '.')} Late ones turn red on Today.</p>
        <p className="su-sent">When the customer does not answer, it closes by itself after {V('close', 'Close by itself', [3, 5, 7, 14, 0].map((n) => ({ id: n, label: n ? `${n} days` : 'never' })), '.')}</p>
        <div className="su-life" aria-hidden="true">{[['Opened', 'Wed 10:00'], ['Late', { 12: 'Wed 22:00', 24: 'Thu 10:00', 48: 'Fri 10:00', 72: 'Sat 10:00' }[d.v.normal], 1], ['We ask', 'Customer is silent'], [d.v.close ? 'Closed' : 'Stays open', d.v.close ? `${d.v.close} days later` : 'Until you close it']].map(([t, s, w]) => <div key={t} className={w ? 'w' : ''}><b>{t}</b><span>{s}</span></div>)}</div>
      </Card>
      <Card title="What the customer is told" pad={false}>
        <Toggle title="Send the ticket number at once" sub="The AI assistant tells it by itself" on={tell} set={(v) => { setTell(v); app.toast(v ? 'Customers get the number' : 'No message when a ticket opens', { undo: () => setTell(!v) }); }} />
        <div className="stack" style={{ padding: '2px 16px 16px' }}>
          <div className="side" role="tablist" style={{ marginInline: -16, paddingInline: 16 }}>{Object.entries(TM).map(([id, m]) => <button type="button" key={id} role="tab" aria-selected={k === id} className="chip" onClick={() => setK(id)}>{m.l}</button>)}</div>
          {!app.wide && bub}
          <Field key={k} label="Text" area={3} value={d.v[k]} onChange={(t) => d.set({ [k]: t })} />
          <div className="row wrap g8"><span className="t-sm muted">Put in:</span>{TM[k].blanks.map((b) => <button type="button" key={b} className="chip sm" onClick={() => d.set({ [k]: `${d.v[k].trimEnd()} {${b}}` })}>{b}</button>)}</div>
        </div>
      </Card>
      <Note>These texts go out inside an open chat, so Meta does not have to approve them.</Note>
    </Page>
  );
}
