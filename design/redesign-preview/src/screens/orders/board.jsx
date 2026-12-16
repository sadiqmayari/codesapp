import { useState } from 'react';
import { AlertTriangle, CheckCheck, ChevronDown, ChevronRight, FileText, Filter, ListChecks, MapPin, MessageCircle, MoreVertical, Phone, RotateCcw, ScanLine, Search, Truck, Undo2, X } from 'lucide-react';
import { ActionSheet, Btn, Chip, City, Code, Collect, ConfirmSheet, Courier, DataList, Empty, IconBtn, Money, Note, Options, Pick, PickSheet, Route, Screen, Sheet, Slip, Stages, Tag, Tick, useApp, useHold, useShop, useTear } from '../../kit/index.jsx';
import { CITY, COURIERS, RATES, act, due, itemsText, lane } from '../../data/shop.js';
import { OrderPane } from './order.jsx';

export const LANES = [{ id: 'confirm', label: 'Confirm' }, { id: 'book', label: 'Book' }, { id: 'dispatch', label: 'Dispatch' }, { id: 'way', label: 'On the way' }, { id: 'done', label: 'Delivered' }];
const AT = { confirm: 0, book: 1, dispatch: 2, way: 3, done: 4 };
/** Where an order stands on the five stops. */
export const standing = (o) => {
  if (o.lane === 'problem') return { at: o.kind === 'address' ? 1 : 3, tone: o.kind === 'tried' || o.kind === 'address' ? 'wait' : 'stop', back: o.kind === 'back' };
  return { at: AT[o.lane], tone: o.lane === 'confirm' ? 'wait' : o.tone === 'wait' && o.lane === 'way' ? 'wait' : 'move' };
};

/* --------------------------------------------------------- courier choice */
export function CourierSheet({ o, onPick }) {
  const r = RATES[o.city] || {};
  const list = Object.entries(r).sort((a, b) => b[1] - a[1]);
  return (
    <Sheet title={`Courier for ${CITY[o.city]}`} sub="Share delivered, last 6 months" flush>
      {list.map(([k, v], i) => (
        <button type="button" key={k} className="li li-sep" aria-selected={k === o.courier} onClick={() => onPick(k)}>
          <Courier k={k} big />
          <span className="grow"><span className="li-t">{COURIERS[k].name}</span><span className="li-s" style={{ display: 'block' }}>about {COURIERS[k].days} days</span></span>
          {i === 0 && <Tag tone="go">Best here</Tag>}
          <span className="code" style={{ fontSize: 25, minWidth: 48, textAlign: 'right' }}>{v}%</span>
        </button>
      ))}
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
      <label className="fld"><span>Note for the rider</span><textarea className="inp" rows={2} defaultValue={v === 'again' ? 'Customer is at home after 5 pm. Please call first.' : 'Customer does not want it any more.'} key={v} /></label>
    </Sheet>
  );
}

/* ------------------------------------------------------------------- slip */
export function OrderSlip({ o, st, onAct, sel, onSel, picking }) {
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
      {o.cancel ? b('Ask why', 'ink', () => app.go('chat', { id: o.chat })) : <><IconBtn sm paper icon={Phone} label="Call" to="call" p={{ name: o.name, o: o.id }} />{b('Confirm', 'go', () => onAct('confirm', o))}</>}</>;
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
    stub = <><CheckCheck size={20} className="c-go" /><span className="grow t-sm b6">{o.scan}</span><span className="t-sm muted">{due(o) ? `Rs ${due(o).toLocaleString('en-US')} with ${c.name}` : 'Paid'}</span></>;
  }
  return (
    <div style={{ position: 'relative' }} {...hold}>
      <Slip stub={stub} tone={o.lane === 'problem' ? o.tone : undefined} torn={st?.torn} gone={st?.gone} sel={sel} onOpen={() => (picking ? onSel() : app.go('order', { id: o.id }))}>
        <span className="row g8" style={{ minHeight: 21 }}>
          <span className="code" style={{ fontSize: 20 }}>#{o.id}</span>
          {o.shop === 'kids' && <span className="t-sm muted">Meher Kids</span>}
          {o.risk && <Tag tone="wait" icon={AlertTriangle}>2 came back</Tag>}
          <span className={`t-sm end ${/day/.test(o.age) && (o.lane === 'confirm' || o.lane === 'book') ? 'c-wait b7' : 'muted'}`} style={picking ? { marginRight: 34 } : null}>{o.age}</span>
        </span>
        <span className="row g12" style={{ marginTop: 7 }}>
          <City c={o.city} />
          <span className="grow"><span className="b7 cut" style={{ display: 'block', fontSize: 17, lineHeight: 1.2 }}>{o.name}</span><span className="t-sm muted cut" style={{ display: 'block' }}>{o.area}, {CITY[o.city]}</span></span>
          <Collect v={o.mode === 'paid' ? o.total : due(o)} mode={o.lane === 'done' && o.mode !== 'paid' ? 'got' : o.mode} />
        </span>
        <span className="t-sm cut" style={{ display: 'block', marginTop: 8 }}>{itemsText(o)}</span>
        <Route {...s} style={{ marginTop: 9 }} />
      </Slip>
      {picking && <span style={{ position: 'absolute', top: 9, right: 13, zIndex: 3 }}><Tick round on={sel} set={onSel} label={`Select order ${o.id}`} /></span>}
    </div>
  );
}

/* ------------------------------------------------------- sheets for a slip */
const SCANS = {
  '61598': [['Out for delivery', 'Karachi, Gulshan', 'Today 09:40'], ['Arrived', 'Karachi', 'Today 05:12'], ['Left the hub', 'Lahore', 'Mon 22:30'], ['Picked up', 'Lahore', 'Mon 17:05'], ['Booked', 'CodesApp', 'Mon 15:58']],
  '61544': [['Nobody picked up the phone', 'Gujranwala', 'Today 11:02'], ['Out for delivery', 'Gujranwala', 'Today 09:15'], ['Arrived', 'Gujranwala', 'Tue 06:40'], ['Picked up', 'Lahore', 'Fri 17:30'], ['Booked', 'CodesApp', 'Fri 16:12']],
};
export function Scans({ o }) {
  const list = SCANS[o.id] || [[o.scan || 'Booked', CITY[o.city], 'Today 10:20'], ['Arrived', CITY[o.city], 'Today 05:40'], ['Picked up', 'Lahore', 'Mon 17:05'], ['Booked', 'CodesApp', 'Mon 15:58']];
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
        <div className="row top between"><div><b style={{ fontSize: 18 }}>{o.name}</b><div>{o.area}</div><div>{CITY[o.city]}</div><div>{o.phone}</div></div><Collect big v={o.mode === 'paid' ? o.total : due(o)} mode={o.mode} adv={o.adv} /></div>
        <div className="t-sm" style={{ marginTop: 10, color: '#56657A' }}>{itemsText(o)}</div>
      </div>
    </Sheet>
  );
}
function BookAllSheet({ n, onGo }) {
  const s = useShop();
  const by = { leopards: 0.39, tcs: 0.29, postex: 0.2, trax: 0.07, mnp: 0.05 };
  let left = n; const rows = Object.entries(by).map(([k, v], i, a) => { const x = i === a.length - 1 ? left : Math.round(n * v); left -= x; return [k, x]; }).filter((x) => x[1] > 0);
  const risk = s.orders.filter((o) => o.lane === 'book' && o.risk).length;
  return (
    <Sheet title={`Book ${n} orders`} sub="Each goes with the best courier for its city" foot={<Btn kind="go" full onClick={onGo}>Book {n} now</Btn>} >
      <div className="card" style={{ boxShadow: 'none', background: 'var(--inset)' }}>{rows.map(([k, x]) => <div className="li" key={k}><Courier k={k} /><span className="grow b7">{COURIERS[k].name}</span><span className="code" style={{ fontSize: 25 }}>{x}</span></div>)}</div>
      {risk > 0 && <Note tone="wait"><b>{risk} stays here.</b> Hassan G. sent two parcels back before. Check that one by hand.</Note>}
    </Sheet>
  );
}
function BookingProgress({ n, done }) {
  return <Sheet title={done < n ? `Booking ${done} of ${n}` : `${n} booked`} sub="You can close this. It keeps going."><div className="meter go" style={{ height: 12 }}><i style={{ width: `${(done / n) * 100}%` }} /></div></Sheet>;
}

/* ------------------------------------------------------------------ board */
const KINDS = [['all', 'All'], ['advice', 'Courier asks', 12], ['address', 'Address', 6], ['tried', 'Tried once', 9], ['back', 'Coming back', 10]];
export function Board({ lane: start = 'book' }) {
  const app = useApp();
  const s = useShop();
  const [st, tear] = useTear();
  const at = start;
  const [sel, setSel] = useState(null);
  const [kind, setKind] = useState('all');
  const [shop, setShop] = useState('all');
  const [prog, setProg] = useState(null);
  const n = (k) => lane(s, k);
  const list = s.orders.filter((o) => o.lane === at && (shop === 'all' || o.shop === shop) && (at !== 'problem' || kind === 'all' || o.kind === kind));
  const more = s.more[at] || 0;
  const setLane = (k) => app.go(k === 'book' ? 'orders' : `orders-${k === 'problem' ? 'problems' : k}`, {}, { replace: true });

  const onAct = (what, o, x) => {
    if (what === 'confirm') tear(o.id, () => { act.confirm(app.store, o.id); app.toast(`#${o.id} confirmed. Ready to book`, { undo: () => act.move(app.store, o.id, 'confirm', { say: o.say, tone: o.tone }) }); });
    if (what === 'book') tear(o.id, () => { const t = act.book(app.store, o.id); app.toast(`Booked with ${COURIERS[o.courier].name} · ${t}`, { undo: () => act.move(app.store, o.id, 'book', { track: undefined, say: o.say }) }); });
    if (what === 'advice') app.open(<AdviceSheet o={o} pick={x} onDone={(v) => tear(o.id, () => { act.move(app.store, o.id, v === 'again' ? 'way' : 'problem', v === 'again' ? { scan: 'New try asked for', tone: undefined, kind: undefined } : { kind: 'back', say: 'Coming back, you asked for it' }); app.toast(v === 'again' ? `${COURIERS[o.courier].name} will try again` : 'The parcel is coming back'); })} />);
  };
  const bookAll = () => {
    const total = n('book') - s.orders.filter((o) => o.lane === 'book' && o.risk).length;
    const run = () => { app.close(); let d = 0; setProg(0); const t = setInterval(() => { d += Math.ceil(total / 14); if (d >= total) { clearInterval(t); setProg(null); act.bookAll(app.store); app.toast(`${total} booked. Labels are ready`, { to: 'orders-dispatch', toLabel: 'Dispatch' }); } else setProg(d); }, 130); };
    app.open(<BookAllSheet n={total} onGo={run} />);
  };
  const selected = sel ? s.orders.filter((o) => sel.includes(o.id)) : [];
  const flip = (id) => setSel((x) => { const y = x || []; return y.includes(id) ? y.filter((i) => i !== id) : [...y, id]; });
  const [pane, setPane] = useState(null);
  const picking = sel !== null && !app.wide;

  let foot = null;
  if (prog != null) foot = <div className="col g8"><div className="row between b7"><span>Booking {prog} of {n('book')}</span><span className="muted t-sm">Keep working, this goes on</span></div><div className="meter go" style={{ height: 10 }}><i style={{ width: `${(prog / n('book')) * 100}%` }} /></div></div>;
  else if (sel && (sel.length || !app.wide)) foot = <div className="row g8"><IconBtn icon={X} label="Clear selection" paper onClick={() => setSel(null)} /><span className="grow" style={{ lineHeight: 1.2 }}><b>{sel.length} selected</b><br /><span className="t-sm muted">Rs {selected.reduce((a, o) => a + due(o), 0).toLocaleString('en-US')} to collect</span></span><IconBtn icon={MoreVertical} label="More" paper onClick={() => app.open(<ActionSheet title={`${sel.length} orders`} items={[{ label: 'Print labels', icon: FileText }, { label: 'Archive', onClick: () => { setSel(null); app.toast(`${sel.length} archived`, { undo: () => {} }); } }, { label: 'Cancel orders', tone: 'stop', onClick: () => app.open(<ConfirmSheet title={`Cancel ${sel.length} orders?`} yes={`Cancel ${sel.length} orders`}>They are cancelled in Shopify too. This cannot be undone.</ConfirmSheet>) }]} />)} />
    {at === 'book' ? <Btn kind="go" disabled={!sel.length} onClick={() => { const ids = sel; setSel(null); ids.forEach((id, i) => setTimeout(() => onAct('book', s.orders.find((o) => o.id === id)), i * 160)); }}>Book {sel.length}</Btn> : at === 'confirm' ? <Btn kind="go" disabled={!sel.length} onClick={() => { sel.forEach((id) => act.confirm(app.store, id)); app.toast(`${sel.length} confirmed`); setSel(null); }}>Confirm {sel.length}</Btn> : <Btn kind="ink" onClick={() => { app.note('Labels'); setSel(null); }}>Labels</Btn>}</div>;
  else if (at === 'book' && n('book') > 1) foot = <Btn kind="go" full icon={Truck} onClick={bookAll}>Book all {n('book') - s.orders.filter((o) => o.lane === 'book' && o.risk).length} with the best couriers</Btn>;
  else if (at === 'confirm') foot = <Btn kind="ink" full icon={MessageCircle} onClick={() => app.toast('Reminder sent to 9 customers')}>Remind 9 who did not reply</Btn>;
  else if (at === 'dispatch') foot = <Btn kind="go" full icon={FileText} to="dispatch">Make load sheets for {n('dispatch')}</Btn>;

  const filters = (
    <div className="side">
      {at === 'problem' ? KINDS.map(([k, l, c]) => <Chip key={k} on={kind === k} n={c} onClick={() => setKind(k)}>{l}</Chip>) : <>
        <Chip icon={Filter} onClick={() => app.open(<FilterSheet />)}>Filter</Chip>
        {!app.wide && <Chip icon={ListChecks} on={picking} onClick={() => setSel(picking ? null : [])}>Select</Chip>}
        <Pick label="Shop" value={shop} onChange={setShop} options={[{ id: 'all', label: 'Both shops' }, { id: 'lane', label: 'Meher Lane' }, { id: 'kids', label: 'Meher Kids' }]} />
        <Pick label="Sort" title="Show first" value="old" options={[{ id: 'old', label: 'Waiting longest' }, { id: 'new', label: 'Newest' }, { id: 'high', label: 'Highest amount' }]} />
      </>}
    </div>
  );
  return (
    <Screen head="orders" foot={foot} className="board" aside={app.wide && pane && s.orders.some((o) => o.id === pane) ? <OrderPane id={pane} onClose={() => setPane(null)} /> : null}
      actions={<><IconBtn icon={Search} label="Search orders" to="search" /><IconBtn icon={ScanLine} label="Scan a parcel" to="search" p={{ scan: true }} /></>}
      under={<div>
        <Stages value={at} onChange={setLane} items={LANES.map((l) => ({ ...l, n: n(l.id) }))} />
        <div className="brow">{app.wide && filters}
          <button type="button" className="branch" aria-selected={at === 'problem'} onClick={() => setLane(at === 'problem' ? 'book' : 'problem')}>
            <AlertTriangle size={19} strokeWidth={2.4} /><span className="grow">{n('problem')} need help <span className="b5">· couriers ask about 12</span></span>{at === 'problem' ? <X size={20} /> : <ChevronRight size={20} />}
          </button></div>
      </div>}>
      <div style={{ height: 2 }} />
      {!app.wide && filters}
      {app.wide ? <OrderTable rows={list} onAct={onAct} sel={sel || []} flip={flip} at={at} st={st} pane={pane} open={setPane} />
        : list.length ? list.map((o) => <OrderSlip key={o.id} o={o} st={st(o.id)} onAct={onAct} picking={picking} sel={sel?.includes(o.id)} onSel={() => flip(o.id)} />)
          : <Empty icon={Truck} title="Nothing here">{at === 'book' ? `${n('confirm')} orders wait for the customer to confirm.` : 'You are up to date.'}</Empty>}
      {more > 0 && list.length > 0 && <Btn full onClick={() => app.note('More orders')}>Show {more} more</Btn>}
    </Screen>
  );
}
function FilterSheet() {
  const app = useApp();
  const [c, setC] = useState(null); const [p, setP] = useState(null); const [d, setD] = useState('any');
  return (
    <Sheet title="Filter orders" foot={<><Btn grow onClick={() => { setC(null); setP(null); setD('any'); }}>Clear</Btn><Btn grow kind="ink" onClick={app.close}>Show orders</Btn></>}>
      <div><span className="lbl">Placed</span><div className="row wrap g8">{[['any', 'Any day'], ['t', 'Today'], ['y', 'Yesterday'], ['w', 'This week'], ['c', 'Pick dates']].map(([k, l]) => <Chip key={k} on={d === k} onClick={() => setD(k)}>{l}</Chip>)}</div></div>
      <div><span className="lbl">Courier</span><div className="row wrap g8">{['leopards', 'tcs', 'postex', 'trax', 'mnp'].map((k) => <Chip key={k} on={c === k} onClick={() => setC(c === k ? null : k)}>{COURIERS[k].name}</Chip>)}</div></div>
      <div><span className="lbl">Payment</span><div className="row wrap g8">{[['cod', 'Cash on delivery'], ['adv', 'Part paid'], ['paid', 'Paid']].map(([k, l]) => <Chip key={k} on={p === k} onClick={() => setP(p === k ? null : k)}>{l}</Chip>)}</div></div>
      <div><span className="lbl">Saved views</span><div className="row wrap g8"><Chip onClick={app.close}>Karachi, over Rs 5,000</Chip><Chip onClick={app.close}>Waiting over a day</Chip></div></div>
    </Sheet>
  );
}

/* ---------------------------------------------------------- laptop table */
function OrderTable({ rows, onAct, sel, flip, at, st, pane, open }) {
  const app = useApp();
  return (
    <div className="card otab">
      <table className="tbl">
        <thead><tr><th style={{ width: 44 }} /><th>Order</th><th>To</th>{!pane && <th>Items</th>}<th className="r">Collect</th><th>{at === 'confirm' ? 'Reply' : 'Courier'}</th>{!pane && <th>Where</th>}<th /></tr></thead>
        <tbody>{rows.map((o) => { const c = COURIERS[o.courier]; const r = (RATES[o.city] || {})[o.courier]; return (
          <tr key={o.id} className={`tap ${st(o.id).torn ? 'tear-row' : ''}`} aria-current={pane === o.id ? 'true' : undefined} onClick={() => open(o.id)}>
            <td><Tick on={sel.includes(o.id)} set={() => flip(o.id)} /></td>
            <td><span className="code" style={{ fontSize: 21 }}>#{o.id}</span><div className={`t-sm ${/day/.test(o.age) ? 'c-wait b7' : 'muted'}`}>{o.age}</div></td>
            <td><span className="row g12"><City c={o.city} size={30} /><span><b className="b7">{o.name}</b><div className="t-sm muted cut" style={{ maxWidth: 190 }}>{o.area}</div></span></span></td>
            {!pane && <td><div className="cut2 t-sm" style={{ maxWidth: 230 }}>{itemsText(o)}</div></td>}
            <td className="r">{o.mode === 'paid' ? <Tag tone="go">Paid</Tag> : <Money v={due(o)} size={23} />}{o.adv ? <div className="t-sm muted">after advance</div> : null}</td>
            <td onClick={(e) => e.stopPropagation()}>{at === 'confirm' ? <span className={`t-sm b6 ${o.tone ? `c-${o.tone}` : 'muted'}`}>{o.say}</span>
              : <button type="button" className="cpick" onClick={() => at === 'book' && app.open(<CourierSheet o={o} onPick={(k) => { app.close(); app.store.set((x) => ({ orders: x.orders.map((y) => (y.id === o.id ? { ...y, courier: k } : y)) })); }} />)}><Courier k={o.courier} />{at === 'book' && <><ChevronDown size={16} className="muted" /><b className="t-sm">{r}%</b></>}</button>}</td>
            {!pane && <td style={{ minWidth: 150 }}><Route {...standing(o)} /><div className={`t-sm cut ${o.tone ? `c-${o.tone}` : 'muted'}`} style={{ maxWidth: 200, marginTop: 4 }}>{o.lane === 'confirm' ? 'Waiting for a yes' : o.scan || o.say || 'Waits for a load sheet'}</div></td>}
            <td className="stubc" onClick={(e) => e.stopPropagation()}>
              {at === 'confirm' && <span className="row g6"><IconBtn sm paper icon={Phone} label="Call" to="call" p={{ name: o.name }} /><Btn size="sm" kind="go" onClick={() => onAct('confirm', o)}>Confirm</Btn></span>}
              {at === 'book' && <Btn size="sm" kind="go" full onClick={() => onAct('book', o)}>Book</Btn>}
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
