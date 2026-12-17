/* Around the board: the filter with its saved views, finished and cancelled
   orders, asking the couriers and the shop for news. */
import { useState } from 'react';
import { Archive, CloudDownload, FileX, PackageSearch, RotateCcw, ScanLine, Truck, Undo2, X } from 'lucide-react';
import { Btn, Chip, Chips, City, ConfirmSheet, DataList, Empty, Field, IconBtn, MonthGrid, Note, Options, Row, Screen, Search, Sheet, Tag, Toggle, WaBubble, fmt, useApp, useShop } from '../../kit/index.jsx';
import { CITY, COURIERS, act, itemsText, order, patchOrder, trackNo, who } from '../../data/shop.js';
import { DAYS, NOF, PAYS, fits, ord, past, pastN, say, setOrd } from './state.js';

/** Only in this preview: a situation you would otherwise have to wait for. */
export const AlsoSee = ({ items }) => <div className="od-also"><span>In this preview, also see</span><div>{items.map(([t, fn]) => <button type="button" key={t} onClick={fn}>{t}</button>)}</div></div>;

/* ----------------------------------------------------------------- filter */
export function FilterSheet({ at }) {
  const app = useApp();
  const s = useShop();
  const { f: now, views } = ord(s);
  const [f, setF] = useState(now);
  const set = (k, v, off = null) => setF((x) => ({ ...x, [k]: x[k] === v ? off : v }));
  const text = say(f); const known = views.some((v) => say(v) === text);
  const use = (v) => { setOrd(app.store, { f: v }); app.close(); };
  const n = s.orders.filter((o) => o.lane === at && fits(o, f)).length;
  const chips = (k, list, off) => <div className="row wrap g8">{list.map(([id, l]) => <Chip key={id} on={f[k] === id} onClick={() => set(k, id, off)}>{l}</Chip>)}</div>;
  return (
    <Sheet title="Filter orders" foot={<><Btn grow onClick={() => setF(NOF)}>Clear</Btn><Btn grow kind="ink" onClick={() => use(f)}>{f.show !== 'open' ? { archived: 'Show archived', cancelled: 'Show cancelled', all: 'Show all orders' }[f.show] : text ? `Show ${n} order${n === 1 ? '' : 's'}` : 'Show open orders'}</Btn></>}>
      {views.length > 0 && <div><span className="lbl">Your saved views</span><div className="od-views">{views.map((v) => <div key={say(v)}><button type="button" onClick={() => use(v)}>{say(v)}</button><IconBtn sm icon={X} size={18} label={`Remove the view ${say(v)}`} onClick={() => setOrd(app.store, { views: views.filter((x) => x !== v) })} /></div>)}</div></div>}
      <div><span className="lbl">Show</span>{chips('show', [['open', 'Open'], ['archived', 'Archived'], ['cancelled', 'Cancelled'], ['all', 'All']], f.show)}</div>
      <div><span className="lbl">Placed</span><div className="row wrap g8">{DAYS.map(([id, l]) => <Chip key={id} on={f.day === id} onClick={() => setF({ ...f, day: id })}>{l}</Chip>)}<Chip on={typeof f.day === 'number'} onClick={() => setF({ ...f, day: 15 })}>{typeof f.day === 'number' ? `${f.day} December` : 'Pick a day'}</Chip></div>
        {typeof f.day === 'number' && <div className="mt12"><MonthGrid value={f.day} onPick={(d) => (d <= 16 ? setF({ ...f, day: d }) : app.toast('That day is still to come'))} /></div>}</div>
      <div><span className="lbl">City</span>{chips('city', ['LHE', 'KHI', 'ISB', 'RWP', 'FSD', 'MUX'].map((k) => [k, CITY[k]]))}</div>
      <div><span className="lbl">Courier</span>{chips('courier', ['leopards', 'tcs', 'postex', 'trax', 'mnp'].map((k) => [k, COURIERS[k].name]))}</div>
      <div><span className="lbl">Payment</span>{chips('pay', PAYS)}<div className="mt8">{chips('min', [[5000, 'Over Rs 5,000']], 0)}</div></div>
      {text && !known && f.show === 'open' && <Btn full onClick={() => { setOrd(app.store, { views: [...views, { ...f }] }); }}>Save this view: {text}</Btn>}
    </Sheet>
  );
}

/* ------------------------------------------------- finished and cancelled */
const PAST = [['archived', 'Archived'], ['cancelled', 'Cancelled'], ['all', 'All']];
export function PastOrders() {
  const app = useApp();
  const s = useShop();
  const { f } = ord(s);
  const [q, setQ] = useState('');
  const set = (show) => setOrd(app.store, { f: { ...f, show } });
  const leave = () => { setOrd(app.store, { f: NOF }); app.go('orders', {}, { replace: true }); };
  const rows = [...(f.show === 'all' ? s.orders.filter((o) => o.lane !== 'archived' && o.lane !== 'cancelled') : []), ...past(s)]
    .filter((o) => (f.show === 'all' || o.lane === f.show) && fits(o, f) && `${o.id} ${o.name} ${CITY[o.city]} ${itemsText(o)}`.toLowerCase().includes(q.toLowerCase().replace('#', '')));
  const n = f.show === 'all' ? null : pastN(s, f.show); const more = !q && !say(f) ? n - rows.length : 0;
  const state = (o) => (o.lane === 'cancelled' ? <Tag tone="stop">Cancelled</Tag> : o.lane === 'archived' ? <Tag tone="go">Finished</Tag> : <Tag tone={o.lane === 'problem' ? 'wait' : 'move'}>{{ confirm: 'Waits for a yes', book: 'To book', dispatch: 'Booked', way: 'On the way', problem: 'Needs help', done: 'Delivered' }[o.lane]}</Tag>);
  const why = (o) => o.say || o.scan || (o.lane === 'dispatch' ? 'Waits for a load sheet' : '');
  const open = (o) => app.go('order', { id: o.id });
  return (
    <Screen title={{ archived: 'Archived orders', cancelled: 'Cancelled orders', all: 'All orders' }[f.show]} sub={{ archived: `${fmt(n)} finished and put away`, cancelled: `${fmt(n)} called off or came back`, all: 'Open, finished and cancelled, newest first' }[f.show]} back={leave}
      foot={<Btn full icon={Undo2} onClick={leave}>Back to open orders</Btn>}>
      <Search placeholder="Order number, name or product" value={q} onChange={setQ} />
      <Chips value={f.show} onChange={set} items={PAST.map(([id, label]) => ({ id, label }))} tail={say(f) ? <Chip on onClick={() => setOrd(app.store, { f: { ...NOF, show: f.show } })}>{say(f)} <X size={16} /></Chip> : null} />
      {rows.length ? <DataList rows={rows} onOpen={open} cols={[
        { id: 'o', label: 'Order', cell: (o) => <span className="code" style={{ fontSize: 21 }}>#{o.id}</span> },
        { id: 'n', label: 'To', cell: (o) => <span className="row g12"><City c={o.city} size={28} /><b>{o.name}</b></span> },
        { id: 'i', label: 'Items', cell: (o) => <span className="t-sm">{itemsText(o)}</span> },
        { id: 'w', label: 'What happened', cell: (o) => <span className="t-sm">{why(o)}<br /><span className="muted">{o.when || `${o.age} ago`}{o.by ? `, ${o.by}` : ''}</span></span> },
        { id: 's', label: '', cell: state },
        { id: 'm', label: 'Total', r: 1, cell: (o) => <span className="code" style={{ fontSize: 22 }}>{fmt(o.total)}</span> },
      ]} card={(o) => (
        <span className="row g12 top"><City c={o.city} size={30} /><span className="grow"><span className="row between g8"><b className="b7 cut">{o.name}</b><span className="code" style={{ fontSize: 21 }}>Rs {fmt(o.total)}</span></span>
          <span className="t-sm" style={{ display: 'block', lineHeight: 1.35 }}>{why(o)}</span><span className="row between g8 t-sm muted" style={{ marginTop: 4 }}><span><span className="code" style={{ fontSize: 16 }}>#{o.id}</span> · {o.when || `${o.age} ago`}{o.by ? `, ${o.by}` : ''}</span>{f.show === 'all' && state(o)}</span></span></span>
      )} /> : <Empty icon={Archive} title="No order fits" action={<Btn onClick={() => { setQ(''); setOrd(app.store, { f: { ...NOF, show: f.show } }); }}>Show all of them</Btn>}>Try the order number or the name.</Empty>}
      {more > 0 && rows.length > 0 && <Btn full onClick={() => app.note('More orders')}>Show {fmt(more)} older ones</Btn>}
    </Screen>
  );
}

/* ---------------------------------------------------- news and lost orders */
const JOBS = [
  { k: 'news', icon: Truck, t: 'Get news from couriers', s: 'Runs on its own every 4 hours', steps: ['Leopards', 'TCS', 'PostEx', 'Trax', 'M&P'].map((x) => `Asking ${x}`) },
  { k: 'miss', icon: PackageSearch, t: 'Look for missing orders', s: 'Compares both shops with this list', steps: ['Reading Meher Lane', 'Reading Meher Kids', 'Comparing'] },
  { k: 'old', icon: CloudDownload, t: 'Bring in old orders', s: 'From before you used CodesApp', steps: ['Reading July', 'Reading August', 'Reading September'], boss: true },
];
const RESULT = {
  news: (store) => {
    const o = order(store.get(), '61598'); const p = order(store.get(), '61590'); const a = o.lane === 'way' && o.ofd; const b = p.lane === 'way' && !p.ofd;
    if (a) act.move(store, o.id, 'done', { scan: 'Delivered 12:38', ofd: undefined });
    if (b) patchOrder(store, p.id, { scan: 'Out for delivery, Lahore', ofd: true });
    return a && b ? '1 delivered, 1 is out for delivery' : 'Nothing new since the last time';
  },
  miss: (store) => {
    const s = store.get(); if (s.orders.some((o) => o.id === '61711')) return 'Nothing is missing';
    const like = order(s, '61709');
    store.set({ orders: [{ ...like, id: '61711', age: '12 min', name: 'Areeba C.', city: 'SKT', area: 'Cantt', courier: 'leopards', street: undefined, paidBy: undefined, items: [['candle', 2]], sub: 2900, ship: 250, off: 0, total: 3150, adv: 0, mode: 'cod', lane: 'confirm', shop: 'lane', phone: who('Areeba C.').phone, tone: undefined, call: undefined, chat: undefined, say: 'Came in late from Shopify' }, ...s.orders] });
    return '1 was missing: #61711 now waits for a yes';
  },
  old: (store) => { store.set((s) => ({ more: { ...s.more, archived: s.more.archived + 214 } })); return '214 old orders are in, under Archived'; },
};
const start = (app, j) => {
  const put = (x) => setOrd(app.store, (o) => ({ sync: { ...o.sync, [j.k]: { ...o.sync[j.k], ...x } } }));
  j.steps.forEach((_, i) => setTimeout(() => put({ run: i + 1 }), i * 650));
  setTimeout(() => { const done = RESULT[j.k](app.store); put({ run: 0, at: 'Just now', done }); app.toast(done); }, j.steps.length * 650);
};
export function BoardMenu() {
  const app = useApp();
  const s = useShop();
  const { sync } = ord(s);
  const show = (k) => { app.close(); setOrd(app.store, { f: { ...NOF, show: k } }); };
  return (
    <Sheet title="Orders" flush>
      {!app.wide && <Row lead={<span className="av"><ScanLine size={22} /></span>} title="Scan a parcel" sub="Opens its order" to="search" p={{ scan: true }} />}
      <Row lead={<span className="av"><Archive size={21} /></span>} title="Archived orders" sub={`${fmt(pastN(s, 'archived'))} finished`} onClick={() => show('archived')} />
      <Row lead={<span className="av"><FileX size={21} /></span>} title="Cancelled orders" sub={`${fmt(pastN(s, 'cancelled'))} called off or came back`} onClick={() => show('cancelled')} />
      <h3 className="od-mh">Is something missing here?</h3>
      {JOBS.filter((j) => !j.boss || app.role === 'owner').map((j) => { const x = sync[j.k]; return (
        <div key={j.k} className="li lead" style={{ minHeight: 76 }}>
          <span className="av"><j.icon size={21} /></span>
          <span className="grow"><span className="li-t" style={{ display: 'block' }}>{j.t}</span>
            <span className="li-s" style={{ display: 'block' }}>{x.run ? `${j.steps[x.run - 1]}, ${x.run} of ${j.steps.length}` : x.done || j.s}</span>
            {x.run ? <span className="meter go" style={{ display: 'block', marginTop: 7 }}><i style={{ width: `${(x.run / j.steps.length) * 100}%` }} /></span> : <span className="li-s" style={{ display: 'block' }}>Last: {x.at}</span>}</span>
          <Btn size="sm" busy={!!x.run} aria-label={j.t} onClick={() => start(app, j)}>{x.run ? '' : 'Start'}</Btn>
        </div>
      ); })}
    </Sheet>
  );
}
export function DownNote() {
  const app = useApp();
  return (
    <div className="od-down"><Note tone="stop" action={app.role === 'owner' ? <Btn size="sm" to="set-stores">Connect it again</Btn> : <Btn size="sm" onClick={() => app.toast('Hina knows about it')}>Tell Hina</Btn>}><b>Meher Lane does not answer since 11:52.</b> New orders wait in Shopify and come in by themselves later. Confirming and booking still work.</Note>
      <IconBtn sm icon={X} label="Hide this" onClick={() => setOrd(app.store, { down: false })} /></div>
  );
}

/* ------------------------------------------------------- one order, asked */
export const askAgain = (app, o) => { patchOrder(app.store, o.id, { say: 'Asked again just now', tone: undefined }); app.toast(`Question sent to ${o.name} again`, { undo: () => patchOrder(app.store, o.id, { say: o.say, tone: o.tone }) }); };
/** The number on the order has no WhatsApp: ask on another one. */
export function OtherNumberSheet({ o }) {
  const app = useApp();
  const [v, set] = useState(''); const [keep, setKeep] = useState(true);
  const d = v.replace(/\D/g, ''); const ok = d.length >= 10; const mask = `${d.slice(0, 4)} ••• ${d.slice(-4)}`;
  const send = () => { patchOrder(app.store, o.id, { say: `Asked on ${mask} just now`, tone: undefined, nowa: undefined, ...(keep ? { phone: mask } : {}) }); app.close(); app.toast(`Question sent to ${mask}`); };
  return (
    <Sheet title="Send to another number" sub={`#${o.id}, ${o.name}, now ${o.phone}`} foot={<Btn kind="go" full disabled={!ok} onClick={send}>{ok ? `Send to ${mask}` : 'Type the number'}</Btn>}>
      <Field label="WhatsApp number" mode="tel" value={v} onChange={set} placeholder="0300 1234567" hint={o.nowa ? 'The number on the order is not on WhatsApp.' : undefined} />
      <div className="card" style={{ boxShadow: 'none', background: 'var(--inset)' }}><Toggle title="Use it for this customer from now on" on={keep} set={setKeep} /></div>
      <WaBubble body={`Please confirm your order #${o.id}: ${itemsText(o)}, Rs ${fmt(o.total)} cash on delivery.`} buttons={['Confirm order', 'Cancel order']} />
    </Sheet>
  );
}
export const askCancel = (app, o, then) => app.open(<ConfirmSheet title={`Cancel #${o.id}?`} yes="Cancel order" onYes={() => { act.move(app.store, o.id, 'cancelled', { was: o.lane, say: 'Cancelled by your team', when: 'Just now', by: app.me.who, tone: undefined, cancel: undefined, track: undefined }); then?.(); app.toast(`#${o.id} is cancelled`); }}>{o.track ? `The booking with ${COURIERS[o.courier].name} is called off first. ` : ''}It is cancelled in Shopify too and the items go back to stock.</ConfirmSheet>);

/* ----------------------------------------------------------- many at once */
export function BulkAdviceSheet({ n, skip, onDone }) {
  const app = useApp();
  const [v, set] = useState('again');
  return (
    <Sheet title={`Answer for ${n} parcels`} sub="Each courier gets the same answer" foot={<Btn kind={v === 'again' ? 'go' : 'stopf'} full onClick={() => { app.close(); onDone(v); }}>{v === 'again' ? `Ask for ${n} new tries` : `Send ${n} back to us`}</Btn>}>
      <Options value={v} onChange={set} options={[{ id: 'again', label: 'Try again', sub: 'They deliver on the next round', lead: <RotateCcw size={22} /> }, { id: 'back', label: 'Return them', sub: 'The parcels come back to your warehouse', lead: <Undo2 size={22} /> }]} />
      {skip > 0 && <Note>{skip} of the ones you picked {skip === 1 ? 'is' : 'are'} left out. No courier asks about {skip === 1 ? 'it' : 'them'}.</Note>}
    </Sheet>
  );
}
/** The couriers answered for what a colleague was booking. */
export const finishHold = (store) => store.set((s) => {
  const listed = s.orders.filter((o) => o.lock && o.lane === 'book'); const rest = Math.min(s.more.book, s.hold - listed.length);
  return { hold: 0, orders: s.orders.map((o) => (listed.includes(o) ? { ...o, lane: 'dispatch', lock: undefined, say: undefined, track: trackNo(o.courier) } : o)), more: { ...s.more, book: s.more.book - rest, dispatch: s.more.dispatch + rest }, wait: { ...s.wait, tcs: s.wait.tcs + rest } };
});
