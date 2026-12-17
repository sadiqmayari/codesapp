/* Alerts, search, menu, my day and the pages you see when something is missing. */
import { useState } from 'react';
import { AlertTriangle, AtSign, Banknote, Bell, BellOff, Camera, CheckCheck, ChevronLeft, ChevronRight, Clock, Compass, Copy, CreditCard, HelpCircle, Laptop, LifeBuoy, Lock, LogIn, LogOut, MapPin, MessageCircle, Moon, Package, Phone, RefreshCw, ScanLine, Search as SearchI, ShoppingBag, Smartphone, Sun, TrendingUp, Undo2, UserRound, Warehouse, WifiOff } from 'lucide-react';
import { Avatar, Btn, Card, Chip, City, Code, Courier, Empty, IconBtn, Link, Logo, MapStamp, Money, N, Note, Options, Ring, Row, Route, STOPS, Screen, Search, Sheet, SwipeRow, Tag, Thumb, Viewfinder, fmt, useApp, useShop } from '../../kit/index.jsx';
import { CITY, COURIERS, PRODUCTS, TODAY, due, itemsText, lane, waiting } from '../../data/shop.js';
import { PLACES, sectionsFor } from '../../data/menu.js';
import { standing } from '../orders/board.jsx';
import { clock } from './clock.js';

/* ----------------------------------------------------------------- alerts */
const ALERTS = [
  { id: 1, g: 'Now', tone: 'stop', icon: AlertTriangle, t: 'Leopards asks about 8 parcels', s: 'They go back tomorrow if nobody answers', to: 'orders-problems', at: '10 min' },
  { id: 2, g: 'Now', tone: 'wait', icon: MessageCircle, t: 'Rabail M. has waited 1 h 41 min', s: 'Messenger: Do you ship to Bani Gala?', to: 'chat', p: { id: 'rabail' }, at: '1 h' },
  { id: 3, g: 'Now', icon: UserRound, t: 'The AI handed you a chat', s: 'Danish P. wants to cancel #61688', to: 'chat', p: { id: 'danish' }, at: '1 h' },
  { id: 4, g: 'Earlier today', tone: 'wait', icon: Warehouse, t: 'Canvas tote is sold out', s: '3 orders wait for it', to: 'stock-item', p: { id: 'tote' }, at: '3 h' },
  { id: 5, g: 'Earlier today', icon: Banknote, t: 'TCS sent a statement', s: 'Rs 1,004,200 · 2 parcels do not match', to: 'statement', at: '4 h' },
  { id: 6, g: 'Earlier today', icon: AtSign, t: 'Sana mentioned you', s: '“@Hina can we give 10% on 6 cushions?”', to: 'chat', p: { id: 'ayesha' }, at: '5 h', read: true },
  { id: 7, g: 'Yesterday', tone: 'go', icon: TrendingUp, t: 'Best Tuesday so far', s: 'Net sales Rs 547,200', to: 'sales-report', at: '1 day', read: true },
];
export function Alerts() {
  const app = useApp();
  const [list, set] = useState(ALERTS);
  const [f, setF] = useState('all');
  const show = list.filter((x) => f === 'all' || !x.read);
  const gone = (x) => { const old = list; set(list.filter((y) => y.id !== x.id)); app.toast('Alert cleared', { undo: () => set(old) }); };
  return (
    <Screen title="Alerts" sub={`${list.filter((x) => !x.read).length} new`} flush paper actions={<><IconBtn icon={CheckCheck} label="Mark all as read" onClick={() => set(list.map((x) => ({ ...x, read: true })))} /><IconBtn icon={Bell} label="What you get alerts for" to="set-notify" /></>}>
      <div className="side" style={{ margin: 0, padding: '6px 12px 12px' }}><Chip on={f === 'all'} onClick={() => setF('all')}>All</Chip><Chip on={f === 'new'} onClick={() => setF('new')} n={list.filter((x) => !x.read).length}>New</Chip></div>
      {['Now', 'Earlier today', 'Yesterday'].map((g) => { const l = show.filter((x) => x.g === g); return l.length ? (
        <section key={g}><h2 className="t-sm b7 muted" style={{ padding: '10px 16px 6px' }}>{g}</h2>
          {l.map((x) => (
            <SwipeRow key={x.id} actions={[{ label: 'Later', icon: Clock, onClick: () => gone(x) }, { label: 'Clear', icon: CheckCheck, tone: 'ink', onClick: () => gone(x) }]}>
              <button type="button" className="li" style={{ minHeight: 72, background: 'var(--paper)', alignItems: 'flex-start', paddingTop: 13 }} onClick={() => { set(list.map((y) => (y.id === x.id ? { ...y, read: true } : y))); app.go(x.to, x.p, { push: true }); }}>
                <span className={`alr ${x.tone || ''}`}><x.icon size={20} /></span>
                <span className="grow"><span className="li-t" style={{ display: 'block', fontWeight: x.read ? 600 : 800 }}>{x.t}</span><span className="li-s" style={{ display: 'block' }}>{x.s}</span></span>
                <span className="col" style={{ alignItems: 'flex-end', gap: 7 }}><span className="t-sm muted nw">{x.at}</span>{!x.read && <span className="dot move" />}</span>
              </button>
            </SwipeRow>
          ))}</section>
      ) : null; })}
      {!show.length && <Empty icon={BellOff} title="Nothing new">You have seen everything.</Empty>}
    </Screen>
  );
}

/* ----------------------------------------------------------------- search */
const GOTO = Object.entries(PLACES).flatMap(([k, p]) => p.sections.map((x) => ({ ...x, place: p.label, icon: p.icon })));
export function SearchPage({ scan, q: q0 = '' }) {
  const app = useApp();
  const s = useShop();
  const [cam, setCam] = useState(!!scan);
  const [q, setQ] = useState(q0);
  const t = q.trim().toLowerCase();
  const digits = t.replace(/\D/g, '');
  const orders = t ? s.orders.filter((o) => (digits.length >= 3 && (o.id.includes(digits) || (o.track || '').toLowerCase().includes(t))) || o.name.toLowerCase().includes(t) || CITY[o.city].toLowerCase().startsWith(t)).slice(0, 5) : [];
  const people = t ? s.chats.filter((c) => c.name.toLowerCase().includes(t)).slice(0, 4) : [];
  const prods = t ? PRODUCTS.filter((p) => `${p.title} ${p.variant}`.toLowerCase().includes(t)).slice(0, 4) : [];
  const pages = t ? GOTO.filter((x) => `${x.title || x.label} ${x.place}`.toLowerCase().includes(t)).slice(0, 4) : [];
  const none = t && !orders.length && !people.length && !prods.length && !pages.length;
  const head = (l) => <h2 className="t-sm b7 muted" style={{ padding: '14px 16px 4px' }}>{l}</h2>;
  return (
    <Screen title={cam ? 'Scan a parcel' : undefined} flush paper actions={<IconBtn icon={SearchI} label="Type instead" onClick={() => setCam(false)} />}
      under={cam ? null : <header className="hd sub" style={{ paddingRight: 12 }}><IconBtn icon={ChevronLeft} size={27} label="Back" onClick={app.back} /><div className="grow"><Search auto placeholder="Order, name, phone, product" value={q} onChange={setQ} trail={<button type="button" className="hit" aria-label="Scan" onClick={() => setCam(true)}><ScanLine size={21} /></button>} /></div></header>}>
      {cam ? (
        <>
          <Viewfinder h={app.wide ? 460 : 420} onScan={() => app.go('order', { id: '61590' }, { replace: true })} label="Tap the picture to scan" />
          <p className="c" style={{ padding: 24 }}>Works with every courier label and with product barcodes. It opens the order or the product.</p>
        </>
      ) : !t ? (
        <>
          {head('Last opened')}
          {[['61676', 'order', { id: '61676' }], ['61544', 'order', { id: '61544' }]].map(([id, to, p]) => { const o = s.orders.find((x) => x.id === id); return <Row key={id} lead={<City c={o.city} size={28} />} title={`#${id} · ${o.name}`} sub={`${STOPS[standing(o).at]} · ${itemsText(o)}`} to={to} p={p} />; })}
          <Row lead={<Avatar name="Hania W." ch="ig" />} title="Hania W." sub="Chat" to="chat" p={{ id: 'hania' }} />
          {head('Try')}
          <div className="row wrap g8" style={{ padding: '4px 16px 20px' }}>{['61676', 'Fatima', 'Karachi', 'mug', 'profit'].map((x) => <Chip key={x} onClick={() => setQ(x)}>{x}</Chip>)}</div>
        </>
      ) : none ? <Empty icon={SearchI} title={`Nothing for “${q}”`} action={<Btn icon={ScanLine} onClick={() => setCam(true)}>Scan instead</Btn>}>Try the order number, the last digits of the phone, or the tracking number.</Empty> : (
        <>
          {orders.length > 0 && <>{head('Orders')}{orders.map((o) => <Row key={o.id} lead={<City c={o.city} size={28} />} title={`#${o.id} · ${o.name}`} trail={<Money v={o.mode === 'paid' ? o.total : due(o)} size={21} />} to="order" p={{ id: o.id }}><span className="row g8 mt4"><Route {...standing(o)} style={{ width: 120 }} /><span className="t-sm muted">{STOPS[standing(o).at]}</span></span></Row>)}</>}
          {people.length > 0 && <>{head('Customers')}{people.map((c) => <Row key={c.id} lead={<Avatar name={c.name} ch={c.ch} />} title={c.name} sub={`${CITY[c.city]} · ${c.buys} orders`} trail={<IconBtn sm icon={MessageCircle} label="Chat" onClick={(e) => { e.stopPropagation(); app.go('chat', { id: c.id }); }} />} to="customer" p={{ id: c.id }} />)}</>}
          {prods.length > 0 && <>{head('Products')}{prods.map((p) => <Row key={p.id} lead={<Thumb p={p} size={44} />} title={p.title} sub={`${p.variant} · ${Math.max(0, p.on - p.held)} ready to sell`} trail={<Money v={p.price} size={21} />} to="stock-item" p={{ id: p.id }} />)}</>}
          {pages.length > 0 && <>{head('Go to')}{pages.map((x) => <Row key={x.id} lead={<span className="av"><x.icon size={21} /></span>} title={x.title || x.label} sub={x.place} to={x.id} />)}</>}
        </>
      )}
    </Screen>
  );
}

/* ------------------------------------------------------------------- menu */
const num = (s, n) => (typeof n === 'function' ? n(s) : n || 0);
export function MenuPage() {
  const app = useApp();
  const s = useShop();
  /* What already has a button in the bar comes last, so nothing is ever missing here. */
  const inBar = app.me.bar.map((b) => b.tab);
  const places = app.me.places.filter((k) => k !== 'setup').sort((a, b) => inBar.includes(a) - inBar.includes(b));
  return (
    <Screen title="Menu" root actions={<><IconBtn icon={SearchI} label="Search" to="search" /><IconBtn icon={Bell} label="Alerts" n={5} to="alerts" /></>}>
      <div className="mn-t">
        <button type="button" className="card" onClick={() => app.go('my-day')}><Avatar name={`${app.me.who} M`} size="s" /><span className="grow"><b className="b8 cut" style={{ display: 'block' }}>{app.me.who}</b><span className="t-sm muted">{app.me.label}</span></span></button>
        <button type="button" className="card" onClick={() => app.go('setup')}><PLACES.setup.icon size={24} /><b className="b8">Settings</b></button>
      </div>
      <div className="w2">
        {places.map((k) => { const p = PLACES[k]; const list = sectionsFor(k, app.role); return list.length ? (
          <section className="card" key={k}>
            <button type="button" className="mn-h" onClick={() => app.go(list[0].id)}><p.icon size={23} /><span className="grow"><b>{p.label}</b></span><ChevronRight size={20} className="muted" /></button>
            <div className="mn">{list.map((x) => <button type="button" key={x.id} onClick={() => app.go(x.id)}>{x.menu || (x.title && x.title.length < 18 ? x.title : x.label)}{num(s, x.n) ? <N>{num(s, x.n)}</N> : null}</button>)}</div>
          </section>
        ) : null; })}
      </div>
      <div className="card"><Row lead={<span className="av"><LifeBuoy size={21} /></span>} title="Help" sub="Write to CodesApp on WhatsApp" onClick={() => app.note('Help chat')} /></div>
    </Screen>
  );
}

/* ----------------------------------------------------------------- my day */
const LOOK = { light: ['Light', Sun], dark: ['Dark', Moon], '': ['Like your phone', Smartphone] };
function ThemeSheet({ now }) {
  const app = useApp(); const [v, set] = useState(now);
  const pick = (x) => { set(x); app.setTheme(x); };
  return <Sheet title="Light or dark" sub="Only on this phone" foot={<Btn kind="ink" full onClick={app.close}>Done</Btn>}><Options value={v} onChange={pick} options={[['light', 'Good in the sun'], ['dark', 'Easier on the eyes at night'], ['', 'Changes when your phone changes']].map(([id, sub]) => { const I = LOOK[id][1]; return { id, label: LOOK[id][0], sub, lead: <I size={22} /> }; })} /></Sheet>;
}
export function MyDay() {
  const app = useApp();
  const s = useShop();
  const own = app.role === 'owner'; const c = clock(app.me.id);
  return (
    <Screen title="My day" sub={`${app.me.who} · ${app.me.label}`} foot={own ? null : <Btn kind={s.out ? 'line' : 'ink'} full icon={s.out ? LogIn : LogOut} onClick={() => { app.store.set({ out: !s.out }); app.toast(s.out ? 'Checked in again' : 'Checked out at 12:40', { undo: () => app.store.set({ out: s.out }) }); }}>{s.out ? 'Check in again' : 'Check out'}</Btn>}>
      <div className="w2">
        <div className="stack">
          {!own && <section className="card" style={{ overflow: 'hidden' }}>
            <div style={{ padding: '16px 16px 12px' }} className="row g16"><Ring v={c.share} size={92} c={s.out ? 'var(--ink)' : 'var(--go)'}><span style={{ fontSize: 26 }}>{c.went}</span></Ring><span className="grow"><b className="t-lg b8">{s.out ? 'You are checked out' : `In since ${c.in}`}</b><span className="muted" style={{ display: 'block' }}>{c.shift}</span></span></div>
            <MapStamp h={92} /><div style={{ padding: '10px 16px 14px' }} className="row g8 t-sm"><MapPin size={17} className="c-go" /> <span style={{ fontSize: 15 }}>Main office, 18 m from the door</span></div>
          </section>}
          {own && <Note>You are the owner, so you do not check in.</Note>}
          {!own && <Card title="This week" pad={false}>{[['Wed', s.out ? `${c.in} to 12:40` : `In since ${c.in}`, c.went], ['Tue', ...c.tue], ['Mon', ...c.mon], ['Sun', 'Day off', '']].map(([d, t, h]) => <Row key={d} title={d} sub={t} val={h} still />)}</Card>}
        </div>
        <div className="stack">
          <Card pad={false}><Row lead={<span className="av"><Clock size={21} /></span>} title="Ask for leave" sub="11 paid days left" to="requests" p={{ add: true }} /><Row lead={<span className="av"><RefreshCw size={20} /></span>} title="Fix a day" sub="Forgot to check in or out" to="requests" p={{ add: 'fix' }} /><Row lead={<span className="av"><Banknote size={21} /></span>} title="My payslips" sub="November waits for approval" to="payslip" /></Card>
          <Card pad={false}><Row lead={<span className="av"><UserRound size={21} /></span>} title="Profile and password" to="set-profile" /><Row lead={<span className="av"><Moon size={21} /></span>} title="Light or dark" val={LOOK[app.theme]?.[0] || LOOK[''][0]} onClick={() => app.open(<ThemeSheet now={app.theme || ''} />)} chev /><Row lead={<span className="av"><LogOut size={21} /></span>} title="Sign out" tone="stop" to="login" /></Card>
        </div>
      </div>
    </Screen>
  );
}

/* ------------------------------------------------ pages for odd moments */
const Odd = ({ icon, title, children, action, bar }) => <Screen title="" root><div style={{ flex: 1, display: 'grid', placeItems: 'center' }}><Empty icon={icon} title={title} action={action}>{children}</Empty></div></Screen>;
export function NotFound() {
  const app = useApp();
  if (app.id === 'not-found') return <Odd icon={Compass} title="This page does not exist" action={<Btn kind="ink" onClick={() => app.go('home')}>Go to Today</Btn>}>The link may be old. Search finds every order, customer and page.</Odd>;
  return <Screen title=""><div style={{ flex: 1, display: 'grid', placeItems: 'center' }}><Empty icon={Compass} title="This screen comes next" action={<Btn kind="ink" onClick={app.back}>Back</Btn>}>It is being drawn now. The same link shows it when it is ready.</Empty></div></Screen>;
}
export const Offline = () => <Odd icon={WifiOff} title="No internet" action={<Btn kind="ink" icon={RefreshCw} onClick={() => {}}>Try again</Btn>}>What you typed is kept. Messages go out as soon as you are back online.</Odd>;
export const Locked = () => <Odd icon={Lock} title="Your day starts at 9:30" action={<Btn icon={Phone}>Call HR</Btn>}>CodesApp opens for you at 9:00. Your work is saved.</Odd>;
export const NotEnabled = () => <Odd icon={HelpCircle} title="Growth Lab is not switched on" action={<Btn kind="ink">Ask CodesApp</Btn>}>It plans ads, posts and videos for you and asks before it spends. CodesApp can switch it on for your shop.</Odd>;
const PAYTO = [['Bank', 'Sample Bank, Lahore'], ['Account name', 'CodesApp (sample)'], ['Account number', '0000 1234 5678'], ['IBAN', 'PK00 SMPL 0000 0000 1234 5678'], ['Bill number', 'INV-204-20261209']];
export function BillingStop() {
  const app = useApp();
  return (
    <Screen title="Meher Lane" root foot={<Btn kind="go" full icon={MessageCircle} onClick={() => app.toast('Pick the photo of the slip. CodesApp answers on WhatsApp')}>Send the payment slip</Btn>}>
      <div style={{ padding: '10px 4px 4px' }}><h2 className="b8" style={{ fontSize: 28, lineHeight: 1.1, letterSpacing: '-.015em' }}>Your shop is paused until the bill is paid</h2><p className="muted mt8">Nothing is lost. Messages and orders still arrive and open again at once.</p></div>
      <Card title="To pay"><Money v={18900} size={46} /><p className="mt8">Growth plan Rs 15,000, AI answers Rs 3,900. Due 9 December.</p></Card>
      <Card title="Send it by bank transfer" sub="Sample details, do not pay here" pad={false}>{PAYTO.map(([l, t]) => <Row key={l} wrap title={t} sub={l} trail={<Btn size="sm" icon={Copy} aria-label={`Copy: ${l}`} onClick={() => app.toast(`${l} copied`)}>Copy</Btn>} still />)}</Card>
      <p className="muted" style={{ padding: '0 4px' }}>Write the bill number with the transfer. We open your shop within an hour.</p>
    </Screen>
  );
}
