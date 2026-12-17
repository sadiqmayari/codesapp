import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Archive, CheckCheck, ChevronDown, ChevronRight, FileText, Filter, ListChecks, Lock, MapPin, MessageCircle, MoreVertical, Package, Phone, RotateCcw, ScanLine, Search, Smartphone, Truck, Undo2, X } from 'lucide-react';
import { ActionSheet, Btn, Chip, City, Code, Collect, ConfirmSheet, Courier, Empty, IconBtn, Link, Money, Note, Options, Pick, Route, Screen, Sheet, Slip, Stages, Tag, Tick, fmt, useApp, useHold, useShop, useTear } from '../../kit/index.jsx';
import { CITY, COURIERS, RATES, act, bookable, due, itemsText, lane, paidText, place, who } from '../../data/shop.js';
import { OrderPane } from './order.jsx';
import { NOF, SORT, fits, holder, moveMany, ord, say, setOrd, shareOut } from './state.js';
import { AlsoSee, BoardMenu, BulkAdviceSheet, DownNote, FilterSheet, OtherNumberSheet, PastOrders } from './tools.jsx';

export const LANES = [{ id: 'confirm', label: 'Confirm' }, { id: 'book', label: 'Book' }, { id: 'dispatch', label: 'Dispatch' }, { id: 'way', label: 'On the way' }, { id: 'done', label: 'Delivered' }];
const AT = { confirm: 0, book: 1, dispatch: 2, way: 3, done: 4 };
/** Where an order stands on the five stops. */
export const standing = (o) => {
  if (o.lane === 'archived') return { at: 4, tone: 'go' };
  if (o.lane === 'cancelled') return { at: o.track ? 3 : 1, tone: 'stop', back: !!o.track };
  if (o.lane === 'problem') return { at: o.kind === 'address' ? (o.was === 'confirm' ? 0 : 1) : 3, tone: o.kind === 'tried' || o.kind === 'address' ? 'wait' : 'stop', back: o.kind === 'back' };
  return { at: AT[o.lane], tone: o.lane === 'confirm' ? 'wait' : o.tone === 'wait' && o.lane === 'way' ? 'wait' : 'move' };
};

/* --------------------------------------------------------- courier choice */
export function CourierSheet({ o, onPick }) {
  const app = useApp();
  const r = RATES[o.city] || {};
  const list = Object.entries(r).sort((a, b) => !!COURIERS[a[0]].bad - !!COURIERS[b[0]].bad || b[1] - a[1]);
  return (
    <Sheet title={`Courier for ${CITY[o.city]}`} sub="Share delivered, last 6 months" flush>
      {list.map(([k, v], i) => (COURIERS[k].bad ? (
        <div key={k} className="li li-sep od-nogo">
          <Courier k={k} big />
          <span className="grow"><span className="li-t">{COURIERS[k].name}</span><span className="li-s c-stop b6" style={{ display: 'block' }}>{COURIERS[k].bad}</span></span>
          {app.role === 'owner' ? <Link onClick={() => { app.close(); app.go('set-couriers'); }}>Fix it</Link> : <Link onClick={() => app.toast('Hina knows about it')}>Tell Hina</Link>}
        </div>
      ) : (
        <button type="button" key={k} className="li li-sep" aria-selected={k === o.courier} onClick={() => onPick(k)}>
          <Courier k={k} big />
          <span className="grow"><span className="li-t">{COURIERS[k].name}</span><span className="li-s" style={{ display: 'block' }}>about {COURIERS[k].days} days</span></span>
          {i === 0 && <Tag tone="go">Best here</Tag>}
          <span className="code" style={{ fontSize: 25, minWidth: 48, textAlign: 'right' }}>{v}%</span>
        </button>
      )))}
    </Sheet>
  );
}
/** Courier asks what to do with a parcel nobody took. */
export function AdviceSheet({ o, pick, onDone }) {
  const app = useApp();
  const [v, set] = useState(pick || 'again');
  return (
    <Sheet title="Answer the courier" sub={`#${o.id} · ${COURIERS[o.courier]?.name} · ${o.track}`}
      foot={<Btn kind={v === 'again' ? 'go' : 'stopf'} full onClick={() => { app.close(); onDone(v); }}>{v === 'again' ? 'Ask for a new try' : 'Send it back to us'}</Btn>}>
      <Note tone="stop"><b>{COURIERS[o.courier]?.name} says:</b> {o.say}</Note>
      <Options value={v} onChange={set} options={[
        { id: 'again', label: 'Try again', sub: 'They deliver on the next round', lead: <RotateCcw size={22} /> },
        { id: 'back', label: 'Return it', sub: 'The parcel comes back to your warehouse', lead: <Undo2 size={22} /> },
      ]} />
      <label className="fld"><span>Note for the rider</span><textarea className="inp" rows={2} defaultValue={v === 'again' ? 'Customer is at home after 17:00. Please call first.' : 'Customer does not want it any more.'} key={v} /></label>
    </Sheet>
  );
}

/* ------------------------------------------------------------------- slip */
export function OrderSlip({ o, st, onAct, sel, onSel, picking, slim }) {
  const app = useApp();
  const hold = useHold(() => onSel?.());
  const s = standing(o);
  const c = COURIERS[o.courier];
  const rate = (RATES[o.city] || {})[o.courier];
  const b = (label, kind, fn, icon) => <Btn size="sm" kind={kind} icon={icon} onClick={fn}>{label}</Btn>;
  let stub = null;
  if (picking) stub = null;
  else if (o.lane === 'confirm') {
    stub = <><span className={`grow t-sm b6 ${o.tone === 'stop' ? 'c-stop' : o.tone === 'wait' ? 'c-wait' : 'muted'}`}>{o.say}</span>
      {o.cancel ? b('Ask why', 'ink', () => app.go('chat', { id: o.chat })) : o.nowa ? <><IconBtn sm paper icon={Phone} label="Call" to="call" p={{ name: o.name, o: o.id }} />{b('Other number', 'line', () => app.open(<OtherNumberSheet o={o} />))}</> : <><IconBtn sm paper icon={Phone} label="Call" to="call" p={{ name: o.name, o: o.id }} />{b('Confirm', 'go', () => onAct('confirm', o))}</>}</>;
  } else if (o.lane === 'book' && o.lock) {
    stub = <><Lock size={19} className="muted" /><span className="grow b6">{holder(app, o)} is booking this</span><Courier k={o.courier} /></>;
  } else if (o.lane === 'book') {
    stub = <><button type="button" className="cpick grow" onClick={() => app.open(<CourierSheet o={o} onPick={(k) => { app.close(); app.store.set((x) => ({ orders: x.orders.map((y) => (y.id === o.id ? { ...y, courier: k } : y)) })); }} />)}>
      <Courier k={o.courier} /><ChevronDown size={18} className="muted" /><span className="t-sm muted" style={{ lineHeight: 1.15 }}><b style={{ color: 'var(--ink)' }}>{rate}%</b> delivered<br />in {CITY[o.city]}</span></button>
      {b('Book', 'go', () => onAct('book', o))}</>;
  } else if (o.lane === 'dispatch') {
    stub = <><Courier k={o.courier} /><span className="grow"><span className="code" style={{ fontSize: 18, letterSpacing: '.03em' }}>{o.track}</span><span className="t-sm muted" style={{ display: 'block' }}>Waits for a load sheet</span></span><Btn size="sm" icon={FileText} onClick={() => app.open(<LabelSheet o={o} />)}>Label</Btn></>;
  } else if (o.lane === 'way') {
    stub = <><Courier k={o.courier} /><span className={`grow t-sm b6 ${o.tone === 'wait' ? 'c-wait' : ''}`}>{o.scan}</span><Btn size="sm" onClick={() => app.open(<TrackSheet o={o} />)}>Track</Btn></>;
  } else if (o.lane === 'problem') {
    const two = o.kind === 'advice';
    stub = <div className="col g8 grow"><span className="row g8 t-sm b6" style={{ color: o.tone === 'stop' ? 'var(--stop-text)' : 'var(--wait-text)' }}>{c && o.track ? <Courier k={o.courier} /> : <MapPin size={19} />}<span>{two ? `${c.name} asks: ` : ''}{o.say}</span></span>
      <span className="row g8" style={{ marginRight: 6 }}>
        {two && <><Btn grow size="sm" kind="go" icon={RotateCcw} onClick={() => onAct('advice', o, 'again')}>Try again</Btn><Btn grow size="sm" icon={Undo2} onClick={() => onAct('advice', o, 'back')}>Return</Btn></>}
        {o.kind === 'address' && <Btn grow size="sm" kind="go" icon={MapPin} to="order-edit" p={{ id: o.id, tab: 'address' }}>Fix the address</Btn>}
        {o.kind === 'tried' && <><Btn grow size="sm" kind="go" icon={MessageCircle} onClick={() => app.toast('Message sent: “The rider came today. When are you at home?”')}>Message customer</Btn><IconBtn sm paper icon={Phone} label="Call" to="call" p={{ name: o.name, o: o.id }} /></>}
        {o.kind === 'back' && <Btn grow size="sm" onClick={() => app.open(<TrackSheet o={o} />)}>Track</Btn>}
      </span></div>;
  } else if (o.lane === 'done') {
    stub = <><CheckCheck size={20} className="c-go" /><span className="grow t-sm b6">{o.scan}</span><span className="t-sm muted">{due(o) ? `Rs ${due(o).toLocaleString('en-US')} with ${c.name}` : paidText(o)}</span></>;
  }
  return (
    <div style={{ position: 'relative' }} className={[slim && 'od-slim', o.lock && 'od-locked'].filter(Boolean).join(' ') || undefined} {...hold}>
      <Slip stub={stub} tone={o.lane === 'problem' ? o.tone : undefined} torn={st?.torn} gone={st?.gone} sel={sel} onOpen={() => (picking ? onSel() : app.go('order', { id: o.id }))}>
        <span className="row g8" style={{ minHeight: 21 }}>
          <span className="code" style={{ fontSize: 20 }}>#{o.id}</span>
          {o.shop === 'kids' && <span className="t-sm muted">Meher Kids</span>}
          {o.risk && <Tag tone="wait" icon={AlertTriangle}>2 came back</Tag>}
          <span className={`t-sm end ${/day/.test(o.age) && (o.lane === 'confirm' || o.lane === 'book') ? 'c-wait b7' : 'muted'}`} style={picking ? { marginRight: 34 } : null}>{o.age}</span>
        </span>
        <span className="row g12" style={{ marginTop: slim ? 3 : 7 }}>
          <City c={o.city} />
          <span className="grow"><span className="b7 cut" style={{ display: 'block', fontSize: 17, lineHeight: 1.2 }}>{o.name}</span><span className="t-sm muted cut" style={{ display: 'block' }}>{place(o)}</span></span>
          <Collect v={o.mode === 'paid' ? o.total : due(o)} mode={o.lane === 'done' && o.mode !== 'paid' ? 'got' : o.mode} />
        </span>
        <span className="row g8 t-sm" style={{ marginTop: slim ? 4 : 8 }}><span className="grow cut">{itemsText(o)}</span>{o.mode === 'paid' && <span className="c-go b6 nw">{paidText(o)}</span>}</span>
        <Route {...s} style={{ marginTop: slim ? 6 : 9 }} />
      </Slip>
      {picking && !o.lock && <span style={{ position: 'absolute', top: 9, right: 13, zIndex: 3 }}><Tick round on={sel} set={onSel} label={`Select order ${o.id}`} /></span>}
    </div>
  );
}

/* ------------------------------------------------------- sheets for a slip */
const SCANS = {
  '61598': [['Out for delivery', 'Karachi, Gulshan', 'Today 09:40'], ['Arrived', 'Karachi', 'Today 05:12'], ['Left the hub', 'Lahore', 'Mon 22:30'], ['Picked up', 'Lahore', 'Mon 17:05'], ['Booked', 'CodesApp', 'Mon 15:58']],
  '61544': [['Nobody picked up the phone', 'Gujranwala', 'Today 11:02'], ['Out for delivery', 'Gujranwala', 'Today 09:15'], ['Arrived', 'Gujranwala', 'Tue 06:40'], ['Picked up', 'Lahore', 'Fri 17:30'], ['Booked', 'CodesApp', 'Fri 16:12']],
};
/** Put away long ago: today's sample times would be wrong. */
export const isOld = (o) => /^(7|9|\d\d+) days/.test(o.age);
export function Scans({ o }) {
  const list = SCANS[o.id] || (isOld(o) && [[o.lane === 'cancelled' ? 'Came back' : 'Delivered', CITY[o.city], o.when || `${o.age} ago`], ['Booked', 'CodesApp', '4 days before']]) || (o.doneAt && [['Delivered', CITY[o.city], o.doneAt], ['Arrived', CITY[o.city], `${o.doneAt.slice(0, 3)} 05:40`], ['Picked up', 'Lahore', 'Sat 17:05'], ['Booked', 'CodesApp', 'Sat 14:00']]) || [[o.scan || 'Booked', CITY[o.city], 'Today 10:20'], ['Arrived', CITY[o.city], 'Today 05:40'], ['Picked up', 'Lahore', 'Mon 17:05'], ['Booked', 'CodesApp', 'Mon 15:58']];
  return <ol className="scans">{list.map((x, i) => <li key={i} className={i === 0 ? 'now' : ''} style={i === 0 && o.tone === 'stop' ? { '--c': 'var(--stop)' } : null}><b>{x[0]}</b><span>{x[1]} · {x[2]}</span></li>)}</ol>;
}
export function TrackSheet({ o }) {
  const app = useApp();
  const c = COURIERS[o.courier];
  return (
    <Sheet title={c.name} sub={o.track} lead={<Courier k={o.courier} big />} foot={<><Btn grow icon={MessageCircle} onClick={() => { app.close(); app.toast(`Tracking link sent to ${o.name}`); }}>Send to customer</Btn><Btn grow kind="ink" onClick={() => { app.close(); app.go('order', { id: o.id }); }}>Open order</Btn></>}>
      <Route {...standing(o)} />
      <Scans o={o} />
    </Sheet>
  );
}
import { Barcode } from '../../kit/index.jsx';
/** The label as it prints, scannable from the screen. */
export function LabelSheet({ o }) {
  const app = useApp();
  return (
    <Sheet title="Courier label" sub={`#${o.id}`} foot={<Btn kind="ink" full onClick={() => { app.close(); app.note('Printing'); }}>Print label</Btn>}>
      <div className="lbl-p">
        <div className="row between"><Courier k={o.courier} big /><Code size={54}>{o.city}</Code></div>
        <div style={{ margin: '10px 0' }}><Barcode code={o.track || 'LE7740218900'} h={60} /></div>
        <div className="row top between"><div><b style={{ fontSize: 18 }}>{o.name}</b><div>{o.street || who(o).street}</div><div>{o.area}</div><div>{CITY[o.city]}</div><div>{o.phone}</div></div><Collect big v={o.mode === 'paid' ? o.total : due(o)} mode={o.mode} adv={o.adv} /></div>
        <div className="t-sm" style={{ marginTop: 10, color: '#56657A' }}>{itemsText(o)}</div>
      </div>
    </Sheet>
  );
}
function BookAllSheet({ n, onGo }) {
  const app = useApp();
  const s = useShop();
  const risk = s.orders.filter((o) => o.lane === 'book' && o.risk).length;
  return (
    <Sheet title={`Book ${n} orders`} sub="Each goes with the best courier for its city" foot={<Btn kind="go" full onClick={onGo}>Book {n} now</Btn>} >
      <div className="card" style={{ boxShadow: 'none', background: 'var(--inset)' }}>{shareOut(n).map(([k, x]) => <div className="li" key={k}><Courier k={k} /><span className="grow b7">{COURIERS[k].name}</span><span className="code" style={{ fontSize: 25 }}>{x}</span></div>)}</div>
      {risk > 0 && <Note tone="wait"><b>{risk} stays here.</b> Hassan G. sent two parcels back before. Check that one by hand.</Note>}
      {s.hold > 0 && <Note icon={Lock}><b>{s.hold} are left out.</b> {holder(app)} is booking them right now.</Note>}
    </Sheet>
  );
}
/* ------------------------------------------------------------------ board */
const KINDS = [['all', 'All'], ['advice', 'Courier asks'], ['address', 'Address'], ['tried', 'Tried once'], ['back', 'Coming back']];
export function Board({ lane: start = 'book', show }) {
  const app = useApp();
  const s = useShop();
  const [st, tear] = useTear();
  const at = start;
  const [sel, setSel] = useState(null);
  const [all, setAll] = useState(false);
  const [kind, setKind] = useState('all');
  const [prog, setProg] = useState(null);
  const [pane, setPane] = useState(null);
  const { f, shop, sort, down } = ord(s);
  /* On a phone the stages fold to one line as soon as the list moves. */
  const top = useRef(null); const [fold, setFold] = useState(false);
  useEffect(() => {
    const el = !app.wide && top.current?.closest('.scr')?.querySelector('[data-scroll]'); if (!el) { setFold(false); return undefined; }
    const on = () => setFold((was) => (was ? el.scrollTop > 6 : el.scrollTop > 40 && el.scrollHeight - el.clientHeight > 220));
    on(); el.addEventListener('scroll', on, { passive: true }); return () => el.removeEventListener('scroll', on);
  }, [app.wide, at, f.show]);
  const put = (x) => setOrd(app.store, x);
  useEffect(() => { if (show) put({ f: { ...NOF, show } }); }, [show]);
  const n = (k) => lane(s, k);
  const kindN = (k) => (k === 'all' ? n('problem') : s.orders.filter((o) => o.lane === 'problem' && o.kind === k).length + s.stuck[k]);
  const text = say(f);
  const list = s.orders.filter((o) => o.lane === at && (shop === 'all' || o.shop === shop) && fits(o, f) && (at !== 'problem' || kind === 'all' || o.kind === kind)).sort(SORT[sort]);
  /* The sample lists a few orders; the rest only exist as a number. */
  const more = text || shop !== 'all' ? 0 : at === 'problem' && kind !== 'all' ? s.stuck[kind] : s.more[at] || 0;
  const clear = () => { setSel(null); setAll(false); };
  const setLane = (k) => { clear(); app.go(k === 'book' ? 'orders' : `orders-${k === 'problem' ? 'problems' : k}`, {}, { replace: true }); };

  const onAct = (what, o, x) => {
    if (what === 'confirm') tear(o.id, () => { act.confirm(app.store, o.id); app.toast(`#${o.id} confirmed. Ready to book`, { undo: () => act.move(app.store, o.id, 'confirm', { say: o.say, tone: o.tone }) }); });
    if (what === 'book') tear(o.id, () => { const t = act.book(app.store, o.id); app.toast(`Booked with ${COURIERS[o.courier].name} · ${t}`, { undo: () => act.move(app.store, o.id, 'book', { track: undefined, say: o.say }) }); });
    if (what === 'advice') app.open(<AdviceSheet o={o} pick={x} onDone={(v) => tear(o.id, () => { act.move(app.store, o.id, v === 'again' ? 'way' : 'problem', v === 'again' ? { scan: 'New try asked for', tone: undefined, kind: undefined } : { kind: 'back', say: 'Coming back, you asked for it' }); app.toast(v === 'again' ? `${COURIERS[o.courier].name} will try again` : 'The parcel is coming back'); })} />);
  };
  const run = (total, risky) => { app.close(); let d = 0; setProg([0, total]); const t = setInterval(() => { d += Math.ceil(total / 14); if (d >= total) { clearInterval(t); setProg(null); act.bookAll(app.store, risky); app.toast(`${total} booked. Labels are ready`, { to: 'orders-dispatch', toLabel: 'Dispatch' }); } else setProg([d, total]); }, 130); };
  const bookAll = () => app.open(<BookAllSheet n={bookable(s)} onGo={() => run(bookable(s))} />);

  /* ---- several at once ---- */
  const can = list.filter((o) => !o.lock);
  const rest = Math.max(0, more - (at === 'book' ? Math.max(0, s.hold - s.orders.filter((o) => o.lane === 'book' && o.lock).length) : 0));
  const picked = sel ? can.filter((o) => all || sel.includes(o.id)) : [];
  const extra = all ? rest : 0; const many = picked.length + extra; const match = can.length + rest;
  const flip = (id) => { const y = all ? can.map((o) => o.id) : sel || []; setAll(false); setSel(y.includes(id) ? y.filter((i) => i !== id) : [...y, id]); };
  const picking = sel !== null && !app.wide;
  const shift = (to, patch, done) => { const undo = moveMany(app.store, picked, at, to, patch, extra); const c = many; clear(); app.toast(done(c), { undo }); };
  const orders = (c) => `${c} order${c === 1 ? '' : 's'}`;
  const M = {
    labels: { label: 'Print the labels', icon: FileText, onClick: () => { app.toast(`${many} labels go to the printer`); clear(); } },
    archive: { label: `Archive ${orders(many)}`, icon: Archive, onClick: () => shift('archived', (o) => ({ was: at, when: 'Just now', say: o.scan || 'Put away by you' }), (c) => `${orders(c)} archived`) },
    ask: { label: 'Ask again on WhatsApp', icon: MessageCircle, sub: picked.some((o) => o.nowa) ? 'Not the one without WhatsApp' : undefined, onClick: () => { const c = many - picked.filter((o) => o.nowa).length; const undo = moveMany(app.store, picked.filter((o) => !o.nowa), at, at, () => ({ say: 'Asked again just now', tone: undefined })); clear(); app.toast(`Question sent to ${c} customers again`, { undo }); } },
    cancel: { label: `Cancel ${orders(many)}`, icon: X, tone: 'stop', onClick: () => app.open(<ConfirmSheet title={`Cancel ${orders(many)}?`} yes={`Cancel ${orders(many)}`} onYes={() => { moveMany(app.store, picked, at, 'cancelled', () => ({ was: at, when: 'Just now', by: app.me.who, say: 'Cancelled by your team', tone: undefined, track: undefined }), extra); clear(); app.toast(`${orders(many)} cancelled`); }}>They are cancelled in Shopify too. This cannot be undone.</ConfirmSheet>) },
    unbook: { label: many === 1 ? 'Cancel the booking' : `Cancel ${many} bookings`, sub: 'The orders go back to Book', icon: Undo2, onClick: () => shift('book', () => ({ track: undefined, say: 'Booking cancelled', tone: undefined }), (c) => `${c} booking${c === 1 ? '' : 's'} cancelled with the couriers`) },
    write: { label: 'Message the customers', icon: MessageCircle, onClick: () => { app.toast(`Message sent to ${many} customers`); clear(); } },
  };
  const of = (k) => picked.filter((o) => o.kind === k); const un = (k) => (all && (kind === 'all' || kind === k) ? s.stuck[k] : 0);
  const asks = of('advice').length + un('advice'); const backs = of('back').length + un('back'); const boss = app.role === 'owner' || app.role === 'dispatch';
  const left = (k, r) => r && app.store.set((x) => ({ stuck: { ...x.stuck, [k]: x.stuck[k] - r } }));
  const answer = () => app.open(<BulkAdviceSheet n={asks} skip={many - asks} onDone={(v) => {
    const r = un('advice'); const undo = moveMany(app.store, of('advice'), at, v === 'again' ? 'way' : 'problem', () => (v === 'again' ? { scan: 'New try asked for', tone: undefined, kind: undefined } : { kind: 'back', say: 'Coming back, you asked for it' }), v === 'again' ? r : 0);
    left('advice', r); if (v === 'back' && r) app.store.set((x) => ({ stuck: { ...x.stuck, back: x.stuck.back + r } }));
    clear(); app.toast(v === 'again' ? `The couriers try ${asks} again` : `${asks} are coming back`, { undo });
  }} />);
  const receive = () => { const r = un('back'); const undo = moveMany(app.store, of('back'), at, 'cancelled', (o) => ({ was: at, when: 'Just now', by: app.me.who, say: 'Came back, refused at the door', kind: undefined, tone: undefined }), r); left('back', r); clear(); app.toast(`${backs} received. The items are in stock again`, { undo }); };
  const A = { label: `Answer the couriers about ${asks}`, sub: 'Try again or return', icon: RotateCcw, onClick: answer }; const R = { label: `Receive ${backs} that came back`, sub: 'Only when the parcel is in your hands', icon: Package, onClick: receive };
  const menu = { confirm: [M.ask, M.archive, M.cancel], book: [M.archive, M.cancel], dispatch: [M.unbook], way: [M.labels], done: [M.labels], problem: [asks > 0 && backs > 0 && boss && R, M.write] }[at].filter(Boolean);
  const off = !many;
  const main = {
    confirm: <Btn kind="go" disabled={off} onClick={() => shift('book', () => ({ say: 'Confirmed by you just now', tone: undefined, call: undefined }), (c) => `${c} confirmed`)}>Confirm {many}</Btn>,
    book: <Btn kind="go" disabled={off} onClick={() => { if (all) { clear(); run(many, true); } else { const ids = picked; clear(); ids.forEach((o, i) => setTimeout(() => onAct('book', o), i * 160)); } }}>Book {many}</Btn>,
    dispatch: <Btn kind="ink" disabled={off} icon={FileText} onClick={M.labels.onClick}>Print {many}</Btn>,
    way: <Btn kind="ink" disabled={off} onClick={() => { app.toast(`Tracking link sent to ${many} customers`); clear(); }}>Send {many} links</Btn>,
    done: <Btn kind="ink" disabled={off} onClick={M.archive.onClick}>Archive {many}</Btn>,
    problem: asks ? <Btn kind="go" onClick={answer}>Answer {asks}</Btn> : backs && boss ? <Btn kind="go" onClick={receive}>Receive {backs}</Btn> : <Btn kind="ink" disabled={off} onClick={M.write.onClick}>Message {many}</Btn>,
  }[at];

  let foot = null;
  if (prog) foot = <div className="col g8"><div className="row between b7"><span>Booking {prog[0]} of {prog[1]}</span><span className="muted t-sm">Keep working, this goes on</span></div><div className="meter go" style={{ height: 10 }}><i style={{ width: `${(prog[0] / prog[1]) * 100}%` }} /></div></div>;
  else if (sel && (many || !app.wide)) foot = <div className="row g8"><IconBtn icon={X} label="Clear selection" paper onClick={clear} /><span className="grow" style={{ lineHeight: 1.2 }}><b>{many} selected</b><br /><span className="t-sm muted">{extra ? `${extra} not on this page` : `Rs ${fmt(picked.reduce((a, o) => a + due(o), 0))} to collect`}</span></span><IconBtn icon={MoreVertical} label="More" paper disabled={off} onClick={() => app.open(<ActionSheet title={orders(many)} items={menu} />)} />{main}</div>;
  else if (at === 'book' && !text && shop === 'all' && bookable(s) > 1) foot = <Btn kind="go" full icon={Truck} onClick={bookAll}>Book all {bookable(s)} with the best couriers</Btn>;
  else if (at === 'confirm') foot = <Btn kind="ink" full icon={MessageCircle} onClick={() => app.toast('Reminder sent to 9 customers')}>Remind 9 who did not reply</Btn>;
  else if (at === 'dispatch') foot = <Btn kind="go" full icon={FileText} to="dispatch">Make load sheets for {n('dispatch')}</Btn>;

  if (f.show !== 'open') return <PastOrders />;
  const pickChip = !app.wide && <Chip icon={ListChecks} on={picking} onClick={() => (picking ? clear() : setSel([]))}>Select</Chip>;
  const filters = (
    <div className="side">
      {at === 'problem' ? <>{KINDS.map(([k, l]) => <Chip key={k} on={kind === k} n={k === 'all' ? null : kindN(k)} onClick={() => { clear(); setKind(k); }}>{l}</Chip>)}{pickChip}</> : <>
        <Chip icon={Filter} onClick={() => app.open(<FilterSheet at={at} />)}>Filter</Chip>
        {text && <button type="button" className="chip" aria-pressed="true" aria-label={`Clear the filter ${text}`} onClick={() => { clear(); put({ f: NOF }); }}>{text}<X size={17} /></button>}
        {pickChip}
        <Pick label="Shop" value={shop} onChange={(v) => { clear(); put({ shop: v }); }} options={[{ id: 'all', label: 'Both shops' }, { id: 'lane', label: 'Meher Lane' }, { id: 'kids', label: 'Meher Kids' }]} />
        <Pick label="Sort" title="Show first" value={sort} onChange={(v) => put({ sort: v })} options={[{ id: 'new', label: 'Newest' }, { id: 'old', label: 'Waiting longest' }, { id: 'high', label: 'Highest amount' }]} />
      </>}
    </div>
  );
  const ask = kindN('advice');
  return (
    <Screen head="orders" foot={foot} className="board" aside={app.wide && pane && s.orders.some((o) => o.id === pane) ? <OrderPane id={pane} onClose={() => setPane(null)} /> : null}
      actions={<><IconBtn icon={Search} label="Search orders" to="search" />{app.wide && <IconBtn icon={ScanLine} label="Scan a parcel" to="search" p={{ scan: true }} />}<IconBtn icon={MoreVertical} label="More about orders" onClick={() => app.open(<BoardMenu />)} /></>}
      under={<div ref={top} className={`od-up ${fold ? 'fold' : ''}`}>
        <Stages value={at} onChange={setLane} items={LANES.map((l) => ({ ...l, n: n(l.id) }))} />
        <div className="brow">{app.wide && filters}
          <button type="button" className="branch" aria-selected={at === 'problem'} onClick={() => setLane(at === 'problem' ? 'book' : 'problem')}>
            <AlertTriangle size={19} strokeWidth={2.4} /><span className="grow"><b>{n('problem')}</b> <span className="od-w">need help {ask > 0 && <span className="b5">· couriers ask about {ask}</span>}</span></span>{at === 'problem' ? <X size={20} /> : <ChevronRight size={20} />}
          </button></div>
        {down && <DownNote />}
      </div>}>
      <div style={{ height: 2 }} />
      {!app.wide && filters}
      {sel && match > 1 && (picking || many > 1) && <div className="od-all"><span className="muted">{all ? `All ${match} are selected` : `${match} orders match`}</span><Link onClick={() => { setAll(!all); setSel([]); }}>{all ? 'Select none' : `Select all ${match}`}</Link></div>}
      {list.length ? (app.wide ? <OrderTable rows={list} onAct={onAct} sel={picked.map((o) => o.id)} flip={flip} at={at} st={st} pane={pane} open={setPane} />
        : list.map((o) => <OrderSlip key={o.id} slim o={o} st={st(o.id)} onAct={onAct} picking={picking} sel={picked.includes(o)} onSel={() => (o.lock ? app.toast(`${holder(app, o)} is booking this one`) : flip(o.id))} />))
        : text || shop !== 'all' ? <Empty icon={Filter} title="No order fits the filter" action={<Btn onClick={() => put({ f: NOF, shop: 'all' })}>Show all {n(at)}</Btn>}>{text || 'This shop has none here.'}</Empty>
          : <Empty icon={Truck} title="Nothing here">{at === 'book' ? `${n('confirm')} orders wait for the customer to confirm.` : 'You are up to date.'}</Empty>}
      {more > 0 && list.length > 0 && <Btn full onClick={() => app.note('More orders')}>Show {more} more</Btn>}
      {!down && !picking && <AlsoSee items={[['The online shop does not answer', () => put({ down: true })]]} />}
    </Screen>
  );
}

/* ---------------------------------------------------------- laptop table */
function OrderTable({ rows, onAct, sel, flip, at, st, pane, open }) {
  const app = useApp();
  return (
    <div className="card otab">
      <table className="tbl">
        <thead><tr><th style={{ width: 44 }} /><th>Order</th><th>To</th>{!pane && <th>Items</th>}<th className="r">Collect</th><th>{at === 'confirm' ? 'Reply' : 'Courier'}</th>{!pane && at !== 'confirm' && <th>Where</th>}<th /></tr></thead>
        <tbody>{rows.map((o) => { const c = COURIERS[o.courier]; const r = (RATES[o.city] || {})[o.courier]; return (
          <tr key={o.id} className={`tap ${st(o.id).torn ? 'tear-row' : ''}`} aria-current={pane === o.id ? 'true' : undefined} onClick={() => open(o.id)}>
            <td>{o.lock ? <span className="hit"><Lock size={18} className="muted" /></span> : <Tick on={sel.includes(o.id)} set={() => flip(o.id)} />}</td>
            <td><span className="code" style={{ fontSize: 21 }}>#{o.id}</span><div className={`t-sm ${/day/.test(o.age) ? 'c-wait b7' : 'muted'}`}>{o.age}</div></td>
            <td><span className="row g12"><City c={o.city} size={30} /><span><b className="b7">{o.name}</b><div className="t-sm muted cut" style={{ maxWidth: 140 }}>{o.area}</div></span></span></td>
            {!pane && <td><div className="cut2 t-sm" style={{ minWidth: 150, maxWidth: 260 }}>{itemsText(o)}</div></td>}
            <td className="r">{o.mode === 'paid' ? <Tag tone="go">{paidText(o)}</Tag> : <Money v={due(o)} size={23} />}{o.adv ? <div className="t-sm muted">after advance</div> : null}</td>
            <td onClick={(e) => e.stopPropagation()}>{at === 'confirm' ? <div className={`t-sm b6 ${o.tone ? `c-${o.tone}` : 'muted'}`} style={{ minWidth: 150 }}>{o.say}</div>
              : <button type="button" className="cpick" onClick={() => at === 'book' && app.open(<CourierSheet o={o} onPick={(k) => { app.close(); app.store.set((x) => ({ orders: x.orders.map((y) => (y.id === o.id ? { ...y, courier: k } : y)) })); }} />)}><Courier k={o.courier} />{at === 'book' && <><ChevronDown size={16} className="muted" /><b className="t-sm">{r}%</b></>}</button>}</td>
            {!pane && at !== 'confirm' && <td><div style={{ minWidth: at === 'book' ? 106 : 132 }}><Route {...standing(o)} /><div className={`t-sm ${o.tone ? `c-${o.tone}` : 'muted'}`} style={{ maxWidth: 200, marginTop: 4, lineHeight: 1.25 }}>{o.scan || o.say || 'Waits for a load sheet'}</div></div></td>}
            <td className="stubc" onClick={(e) => e.stopPropagation()}>
              {at === 'confirm' && <span className="row g6"><IconBtn sm paper icon={Phone} label="Call" to="call" p={{ name: o.name }} />{o.nowa ? <Btn size="sm" icon={Smartphone} onClick={() => app.open(<OtherNumberSheet o={o} />)}>Other number</Btn> : <Btn size="sm" kind="go" onClick={() => onAct('confirm', o)}>Confirm</Btn>}</span>}
              {at === 'book' && o.lock && <span className="t-sm b6 muted">{holder(app, o)} is booking this</span>}
              {at === 'book' && !o.lock && <Btn size="sm" kind="go" full onClick={() => onAct('book', o)}>Book</Btn>}
              {at === 'dispatch' && <Btn size="sm" full onClick={() => app.open(<LabelSheet o={o} />)}>Label</Btn>}
              {(at === 'way' || at === 'done') && <Btn size="sm" full onClick={() => app.open(<TrackSheet o={o} />)}>Track</Btn>}
              {at === 'problem' && (o.kind === 'advice' ? <span className="row g6"><Btn size="sm" kind="go" onClick={() => onAct('advice', o, 'again')}>Try again</Btn><Btn size="sm" onClick={() => onAct('advice', o, 'back')}>Return</Btn></span> : o.kind === 'address' ? <Btn size="sm" kind="go" full to="order-edit" p={{ id: o.id, tab: 'address' }}>Fix address</Btn> : <Btn size="sm" full onClick={() => app.open(<TrackSheet o={o} />)}>Track</Btn>)}
            </td>
          </tr>
        ); })}</tbody>
      </table>
    </div>
  );
}
