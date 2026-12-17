import { useState } from 'react';
import { AlertTriangle, Archive, CheckCheck, ChevronDown, ChevronUp, Copy, FileText, MapPin, MessageCircle, MoreVertical, Package, Pencil, Phone, Plus, RotateCcw, Scissors, ShoppingBag, Smartphone, Ticket, Truck, Undo2, Wallet, X } from 'lucide-react';
import { ActionSheet, Avatar, Barcode, Btn, Choose, Code, Collect, ConfirmSheet, Courier, Field, IconBtn, Link, Money, Note, Options, PickSheet, Route, Row, STOPS, Screen, Search, Sheet, Stepper, Switch, Tabs, Tag, Thumb, fmt, useApp, useShop } from '../../kit/index.jsx';
import { CITY, COURIERS, PRODUCTS, RATES, act, bestFor, chatOf, due, order, paidText, patchOrder, place, prod, who } from '../../data/shop.js';
import { AdviceSheet, CourierSheet, LabelSheet, Scans, isOld, standing } from './board.jsx';
import { bringBack, holder, putAway } from './state.js';
import { OtherNumberSheet, askAgain, askCancel } from './tools.jsx';

const TIMES = { confirm: ['10:42'], book: ['10:36', '10:42'], dispatch: ['Mon 11:04', 'Mon 11:20', 'Mon 15:58'], way: ['Mon 11:04', 'Mon 11:20', 'Mon 15:58', 'Mon 17:05'], problem: ['Fri 10:02', 'Fri 10:40', 'Fri 16:12', 'Today 11:02'], done: ['Sat 09:10', 'Sat 09:31', 'Sat 14:00', 'Sat 17:20', 'Today 11:20'] };

/* ---------------------------------------------------- the part that tears */
/** The stub: one sentence, then the one next step. Same rule as the app's
 *  deriveNextStep: what an order needs now is decided in one place. */
export function OrderStub({ o, pane }) {
  const app = useApp();
  const [torn, setTorn] = useState(false);
  const run = (fn) => { if (torn) return; setTorn(true); setTimeout(() => { fn(); setTorn(false); }, app.still ? 0 : 420); };
  const c = COURIERS[o.courier];
  const rate = (RATES[o.city] || {})[o.courier];
  const pick = () => app.open(<CourierSheet o={o} onPick={(k) => { app.close(); patchOrder(app.store, o.id, { courier: k }); }} />);
  const advice = (p) => app.open(<AdviceSheet o={o} pick={p} onDone={(v) => run(() => { act.move(app.store, o.id, v === 'again' ? 'way' : 'problem', v === 'again' ? { scan: 'New try asked for', tone: undefined, kind: undefined } : { kind: 'back', say: 'Coming back, you asked for it' }); app.toast(v === 'again' ? `${c.name} will try again` : 'The parcel is coming back'); })} />);
  let say; let go; let tone;
  if (o.lane === 'archived') {
    say = <>{o.say}. Archived {o.when?.toLowerCase() === 'just now' ? 'just now' : `on ${o.when}`}.</>;
    go = <><Btn grow icon={Ticket} to="ticket-new" p={{ o: o.id }}>Report a problem</Btn><Btn grow kind="ink" icon={Undo2} onClick={() => { bringBack(app.store, o); app.toast(`#${o.id} is open again`, { undo: () => putAway(app.store, o) }); }}>Bring it back</Btn></>;
  } else if (o.lane === 'cancelled') {
    tone = 'stop'; say = <>{!/^Cancelled/.test(o.say) && <b>Cancelled. </b>}{o.say}. {o.when}{o.by ? `, ${o.by}` : ''}.</>;
    go = <Btn full kind="ink" icon={ShoppingBag} to="new-order">Make a new order</Btn>;
  } else if (o.lane === 'book' && o.lock) {
    say = <><b>{holder(app, o)} is booking this right now.</b> You cannot change it until it is done.</>;
    go = <><Btn grow icon={MessageCircle} to="teamchat">Write to {holder(app, o)}</Btn><Btn grow kind="go" disabled>Book parcel</Btn></>;
  } else if (o.lane === 'confirm' && o.nowa) {
    tone = 'stop'; say = <><b>This number is not on WhatsApp.</b> Call, or ask on another number.</>;
    go = <><IconBtn paper icon={Phone} label="Call" to="call" p={{ name: o.name, o: o.id }} /><Btn grow icon={Smartphone} onClick={() => app.open(<OtherNumberSheet o={o} />)}>Other number</Btn><Btn kind="go" grow onClick={() => run(() => { act.confirm(app.store, o.id); app.toast(`#${o.id} confirmed`, { undo: () => act.move(app.store, o.id, 'confirm', { say: o.say, tone: o.tone }) }); })}>Confirm</Btn></>;
  } else if (o.lane === 'confirm' && o.cancel) {
    tone = 'stop'; say = <><b>{o.name.split(' ')[0]} wants to cancel.</b> Ask why first: one in three keeps the order.</>;
    go = <><Btn grow kind="stop" onClick={() => askCancel(app, o, () => app.go('orders-confirm'))}>Cancel order</Btn><Btn kind="ink" grow icon={MessageCircle} to="chat" p={{ id: o.chat }}>Ask why</Btn></>;
  } else if (o.lane === 'confirm') {
    tone = o.tone; say = o.say;
    go = <><Btn icon={Phone} to="call" p={{ name: o.name, o: o.id }}>Call</Btn><Btn kind="go" grow icon={CheckCheck} onClick={() => run(() => { act.confirm(app.store, o.id); app.toast(`#${o.id} confirmed`, { undo: () => act.move(app.store, o.id, 'confirm', { say: o.say, tone: o.tone }) }); })}>Confirm order</Btn></>;
  } else if (o.lane === 'book') {
    say = o.risk ? <><b className="c-wait">Returned 2 parcels before.</b> Ask for an advance or call first.</> : <>{c.name} delivers <b>{rate}%</b> in {CITY[o.city]}, about {c.days} days.</>;
    go = <><button type="button" className="btn line" style={{ padding: '0 10px' }} onClick={pick} aria-label="Change courier"><Courier k={o.courier} /><ChevronDown size={18} /></button>
      <Btn kind="go" grow icon={Truck} onClick={() => run(() => { const t = act.book(app.store, o.id); app.toast(`Booked · ${t}`, { undo: () => act.move(app.store, o.id, 'book', { track: undefined, say: o.say }) }); })}>Book parcel</Btn></>;
  } else if (o.lane === 'dispatch') {
    say = <>Booked with {c.name}. It leaves with the next load sheet.</>;
    go = <><Btn grow icon={FileText} onClick={() => app.open(<LabelSheet o={o} />)}>Print label</Btn><Btn grow kind="ink" to="dispatch">Load sheets</Btn></>;
  } else if (o.lane === 'way') {
    say = <>{o.scan}. {o.ofd ? 'Arrives today.' : 'Usually 1 more day.'}</>; tone = o.tone;
    go = <><Btn icon={Phone} to="call" p={{ name: o.name, o: o.id }}>Call</Btn><Btn grow kind="ink" icon={MessageCircle} onClick={() => app.toast(`Tracking link sent to ${o.name}`)}>Send tracking link</Btn></>;
  } else if (o.lane === 'done') {
    say = due(o) ? <><b>Rs {fmt(due(o))}</b> is with {c.name}. They usually pay in 9 days.</> : `Delivered. ${paidText(o)}. Nothing left to do.`;
    go = <><Btn grow icon={Ticket} to="ticket-new" p={{ o: o.id }}>Report a problem</Btn><Btn grow kind="ink" icon={MessageCircle} onClick={() => app.go('chat', { id: chatOf(app.store, o) })}>Open chat</Btn></>;
  } else if (o.kind === 'address') {
    tone = 'wait'; say = o.say;
    go = <><Btn icon={Phone} to="call" p={{ name: o.name, o: o.id }}>Call</Btn><Btn kind="go" grow icon={MapPin} to="order-edit" p={{ id: o.id, tab: 'address' }}>Fix the address</Btn></>;
  } else if (o.kind === 'advice') {
    tone = 'stop'; say = <><b>{c.name} asks:</b> {o.say}. Try again or send it back?</>;
    go = <><Btn grow icon={Undo2} onClick={() => advice('back')}>Return it</Btn><Btn kind="go" grow icon={RotateCcw} onClick={() => advice('again')}>Try again</Btn></>;
  } else if (o.kind === 'tried') {
    tone = 'wait'; say = <>{o.say}. {c.name} tries again tomorrow.</>;
    go = <><Btn icon={Phone} to="call" p={{ name: o.name, o: o.id }}>Call</Btn><Btn kind="go" grow icon={MessageCircle} onClick={() => app.toast(`Message sent to ${o.name}`)}>Message customer</Btn></>;
  } else {
    tone = 'stop'; say = o.say;
    go = <><Btn grow icon={Phone} to="call" p={{ name: o.name, o: o.id }}>Ask why</Btn><Btn grow kind="ink" to="returns-scan">Receive it</Btn></>;
  }
  return (
    <div className={`stub-in ${torn ? 'torn' : ''}`} key={o.lane + (o.kind || '')}>
      <p className={`t-sm b5 ${tone ? `c-${tone}` : ''}`} style={{ fontSize: 15, padding: '0 4px 9px', lineHeight: 1.3 }}>{say}</p>
      <div className={`row g8 ${pane ? 'wrap' : ''}`}>{go}</div>
    </div>
  );
}

/* ------------------------------------------------------------- order page */
const Sect = ({ title, link, children, flush }) => <section className={`osec ${flush ? 'flush' : ''}`}><div className="osec-h"><h2 className="h">{title}</h2>{link}</div>{children}</section>;

export function OrderTop({ o, big }) {
  const app = useApp();
  const s = standing(o);
  const t = isOld(o) ? [] : (o.kind === 'address' && TIMES[o.was || 'book']) || (o.lane === 'done' && !o.track && TIMES.book) || (o.doneAt && [...TIMES.done.slice(0, 4), o.doneAt]) || TIMES[o.lane] || [];
  return (
    <div className="otop">
      <div className="row top g12">
        <span style={{ paddingTop: 2 }}><Code size={56}>{o.city}</Code></span>
        <div className="grow" style={{ paddingTop: 1 }}>
          <b className="b8 t-xl cut" style={{ display: 'block' }}>{o.name}</b>
          <span className="muted t-md" style={{ display: 'block', lineHeight: 1.25 }}>{place(o)}</span>
          {o.mode === 'paid' && <span className="c-go b6 t-sm" style={{ display: 'block' }}>{paidText(o)}</span>}
        </div>
        {o.lane === 'cancelled' ? <span className="r t-sm c-stop b7">Nothing<br />to collect</span> : <Collect big={big} v={o.mode === 'paid' ? o.total : due(o)} mode={['done', 'archived'].includes(o.lane) && o.mode !== 'paid' ? 'got' : o.mode} adv={o.adv} />}
      </div>
      <Route {...s} labels times={t} style={{ marginTop: 18 }} />
      {o.track && (
        <button type="button" className="otrk" onClick={() => app.toast('Tracking number copied')}><Courier k={o.courier} /><span className="code grow" style={{ fontSize: 23, letterSpacing: '.04em' }}>{o.track}</span><Copy size={18} className="muted" /></button>
      )}
    </div>
  );
}
function Items({ o }) {
  return (
    <Sect title={(() => { const n = o.items.reduce((a, [, q]) => a + q, 0); return `${n} item${n === 1 ? '' : 's'}`; })()} link={!o.track && !o.lock && !['archived', 'cancelled'].includes(o.lane) && <Link icon={Pencil} to="order-edit" p={{ id: o.id }}>Edit</Link>} flush>
      {o.items.map(([p, q]) => { const x = prod(p); const free = x.on - x.held; return (
        <Row key={p} lead={<Thumb p={x} size={52} />} title={x.title} sub={<>{x.variant} · shelf {x.shelf}{free < 1 && <b className="c-stop"> · none free</b>}</>} trail={<span className="r"><Money v={x.price * q} size={21} /><span className="t-sm muted" style={{ display: 'block' }}>{q} × {fmt(x.price)}</span></span>} />
      ); })}
    </Sect>
  );
}
function Customer({ o }) {
  const app = useApp();
  const w = who(o); const go = (to) => () => app.go(to, { id: chatOf(app.store, o) });
  return (
    <Sect title="Customer" flush>
      <Row lead={<Avatar name={o.name} ch={o.nowa ? undefined : 'wa'} />} title={o.name} sub={w.back ? <span className="c-wait b6">{w.n} {w.n === 1 ? 'order' : 'orders'}, {w.back} came back</span> : w.n === 1 ? `First order${w.spent ? ` · Rs ${fmt(w.spent)} spent` : ''}` : `${w.n} orders, none came back${w.spent ? ` · Rs ${fmt(w.spent)} spent` : ''}`} onClick={go('customer')} />
      <div className="row g8" style={{ padding: '2px 16px 14px' }}>
        <Btn size="sm" grow icon={MessageCircle} disabled={o.nowa} onClick={go('chat')}>{o.nowa ? 'Not on WhatsApp' : 'Chat'}</Btn>
        <Btn size="sm" grow icon={Phone} to="call" p={{ name: o.name, o: o.id }}>Call</Btn>
      </div>
      <Row title={o.phone} sub="Phone" trail={<IconBtn sm icon={Copy} label="Copy phone" onClick={() => app.toast('Phone copied')} />} still />
      <Row wrap title={<>{o.street || w.street}<br />{place(o)}</>} sub={o.kind === 'address' ? <span className="c-wait b6">{o.say}</span> : 'Address'} trail={o.track || o.lock || ['archived', 'cancelled'].includes(o.lane) ? null : <IconBtn sm icon={Pencil} label="Edit address" to="order-edit" p={{ id: o.id, tab: 'address' }} />} still />
    </Sect>
  );
}
function Delivery({ o }) {
  const app = useApp();
  if (!o.track) return null;
  return (
    <Sect title="Delivery" link={<Link icon={FileText} onClick={() => app.open(<LabelSheet o={o} />)}>Label</Link>}>
      <Scans o={o} />
      {o.lane === 'dispatch' && <div style={{ marginTop: 14 }}><Barcode code={o.track} /></div>}
    </Sect>
  );
}
function Extra({ o }) {
  const app = useApp();
  const [tags, set] = useState(isOld(o) ? (who(o).n > 1 ? ['Repeat buyer'] : []) : ['Wedding gift', o.mode === 'adv' ? 'Advance' : 'Repeat buyer']);
  return (
    <Sect title="Tags and note">
      <div className="row wrap g8">
        {tags.map((t) => <button type="button" key={t} className="chip sm" onClick={() => { set(tags.filter((x) => x !== t)); app.toast(`Tag “${t}” removed`, { undo: () => set(tags) }); }}>{t} <X size={15} className="muted" /></button>)}
        <button type="button" className="chip sm" onClick={() => app.open(<PickSheet title="Add a tag" options={['Urgent', 'Call before delivery', 'Gift wrap', 'VIP']} onPick={(v) => { set([...new Set([...tags, v])]); app.close(); }} />)}><Plus size={16} /> Tag</button>
      </div>
      <textarea className="inp" style={{ marginTop: 12, minHeight: 74, background: 'var(--inset)' }} defaultValue={isOld(o) ? '' : 'Wants it before Friday, wedding on Saturday.'} placeholder="Nothing written" aria-label="Note for the team" />
    </Sect>
  );
}
function MoneyTab({ o }) {
  const app = useApp();
  const [adv, setAdv] = useState(o.adv);
  const line = (l, v, x) => <div className="row between" style={{ minHeight: 34 }}><span className={x ? 'b8' : 'muted'}>{l}</span><Money v={v} size={x ? 26 : 20} /></div>;
  return (
    <>
      <Sect title="What the customer pays">
        {line('Items', o.sub)}{o.off ? line('Discount', -o.off) : null}{line('Delivery', o.ship)}{line('Order total', o.total, 1)}
        {adv ? line('Advance received', -adv) : null}{o.mode === 'paid' && line(paidText(o), adv - o.total)}
        <div className="row between" style={{ marginTop: 10, padding: '12px 0 2px', boxShadow: '0 -1px 0 var(--line)' }}><b className="b8 t-lg">{['done', 'archived'].includes(o.lane) ? 'Collected at the door' : 'To collect at the door'}</b><Money v={o.mode === 'paid' ? 0 : o.total - adv} size={34} /></div>
        {!o.track && o.mode !== 'paid' && !['archived', 'cancelled'].includes(o.lane) && <Btn full icon={Wallet} className="mt12" onClick={() => app.open(<AdvanceSheet o={o} adv={adv} onSave={(v) => { setAdv(v); patchOrder(app.store, o.id, { adv: v, mode: v ? 'adv' : 'cod' }); app.toast(v ? `Advance of Rs ${fmt(v)} saved` : 'Advance removed'); }} />)}>{adv ? 'Change the advance' : 'Record an advance'}</Btn>}
      </Sect>
      <Sect title="What the courier pays you">
        {line('Cash collected', o.mode === 'paid' ? 0 : o.total - adv)}{line('Delivery charge, about', -215)}
        <p className="t-sm muted mt8">{o.lane === 'done' ? `Not on a ${COURIERS[o.courier].name} statement yet.` : 'Shows here when the courier sends the statement.'}</p>
      </Sect>
    </>
  );
}
function AdvanceSheet({ o, adv, onSave }) {
  const app = useApp();
  const [v, set] = useState(String(adv || 1000));
  const n = +v.replace(/\D/g, '') || 0;
  return (
    <Sheet title="Advance received" sub={`#${o.id} · total Rs ${fmt(o.total)}`} foot={<Btn kind="go" full disabled={n >= o.total} onClick={() => { app.close(); onSave(n); }}>{n >= o.total ? 'This is the full amount' : `Save · courier collects Rs ${fmt(o.total - n)}`}</Btn>}>
      <Field label="Amount" lead={<b>Rs</b>} mode="numeric" value={v} onChange={set} hint={n >= o.total ? 'This is the full amount. Mark the order as paid instead.' : 'Saved in CodesApp and on the Shopify order.'} />
      <div className="row g8 wrap">{[500, 1000, 1500, 2000].map((x) => <Btn key={x} size="sm" kind="soft" onClick={() => set(String(x))}>Rs {fmt(x)}</Btn>)}</div>
    </Sheet>
  );
}
function Activity({ o }) {
  const [log, set] = useState(isOld(o) ? [[o.say, o.when], ['Order confirmed', 'On WhatsApp, a few days before']] : [
    ...(o.paidNow ? [[`Marked as ${paidText(o).toLowerCase()}`, `${o.paidNow} · just now`, 'go']] : []), ...(o.track ? [['Booked with ' + COURIERS[o.courier].name, 'Bilal · Mon 15:58', 'move']] : []),
    ['Customer tapped Confirm order', 'WhatsApp · 10:42', 'go'], ['Confirmation message read', '10:40'], ['Sana called, customer answered', '2 min · 10:38'], ['Order created from the chat', 'Sana · 10:36'],
  ]);
  const [v, setV] = useState('');
  return (
    <Sect title="What happened">
      <div className="row g8" style={{ marginBottom: 16 }}><input className="inp" style={{ background: 'var(--inset)' }} placeholder="Write a note for the team" value={v} onInput={(e) => setV(e.target.value)} aria-label="Note" /><Btn kind="ink" disabled={!v.trim()} onClick={() => { set([[v, 'You · now', 'note'], ...log]); setV(''); }}>Add</Btn></div>
      <ol className="scans">{log.map((x, i) => <li key={i} className={i === 0 ? 'now' : ''} style={{ '--c': x[2] === 'go' ? 'var(--go)' : 'var(--move)' }}><b>{x[0]}</b><span>{x[1]}</span></li>)}</ol>
    </Sect>
  );
}
/** "Paid" always asks how, and the answer shows wherever the order does. */
function PaidSheet({ o }) {
  const app = useApp(); const [how, set] = useState('cash');
  const save = () => { const was = { mode: o.mode, paidBy: o.paidBy, paidNow: o.paidNow }; const x = { mode: 'paid', paidBy: how, paidNow: app.me.who }; patchOrder(app.store, o.id, x); app.close(); app.toast(`#${o.id}: ${paidText(x).toLowerCase()}`, { undo: () => patchOrder(app.store, o.id, was) }); };
  return (
    <Sheet title={`How did ${o.name.split(' ')[0]} pay?`} sub={`Rs ${fmt(due(o))} for #${o.id}`} foot={<Btn kind="go" full onClick={save}>Rs {fmt(due(o))} received</Btn>}>
      <Options value={how} onChange={set} options={[{ id: 'cash', label: 'Cash', sub: 'In your hand, not with the courier' }, { id: 'bank', label: 'Bank', sub: 'A transfer, Easypaisa or JazzCash' }, { id: 'card', label: 'Card', sub: 'With a payment link' }]} />
      <Note>{o.track ? `Tell ${COURIERS[o.courier].name} not to collect. ` : 'The courier collects nothing then. '}Shopify shows it as paid too.</Note>
    </Sheet>
  );
}
export function orderMenu(app, o) {
  const open = !o.track && ['confirm', 'book', 'problem'].includes(o.lane); const c = COURIERS[o.courier]?.name;
  const gone = o.lane === 'way' || o.lane === 'problem'; const over = o.lane === 'archived' || o.lane === 'cancelled';
  const undoTo = (x) => () => patchOrder(app.store, o.id, { ...o, ...x });
  app.open(<ActionSheet title={`#${o.id}`} sub={`${o.name}, ${o.phone}`} items={[
    o.lane === 'confirm' && !o.nowa && { label: 'Ask again on WhatsApp', sub: o.sent ? `Last sent ${o.sent}` : undefined, icon: MessageCircle, onClick: () => askAgain(app, o) },
    o.lane === 'confirm' && { label: 'Send to another number', sub: o.nowa ? 'This one is not on WhatsApp' : undefined, icon: Smartphone, onClick: () => app.open(<OtherNumberSheet o={o} />) },
    o.lane === 'confirm' && { label: 'No answer', sub: 'Marks the order, keeps it here', icon: Phone, onClick: () => { patchOrder(app.store, o.id, { say: 'Called, no answer', tone: 'wait' }); app.toast('Marked: no answer'); } },
    (o.lane === 'confirm' || (o.lane === 'book' && !o.lock)) && { label: 'The address is wrong', sub: 'Holds the order until it is fixed', icon: MapPin, onClick: () => { patchOrder(app.store, o.id, { lane: 'problem', kind: 'address', was: o.lane, tone: 'wait', say: 'You marked the address as wrong' }); app.toast(`#${o.id} waits under “need help”`, { undo: undoTo({ kind: undefined, was: undefined }) }); } },
    open && !o.lock && { label: 'Hand over without a courier', sub: 'Pickup or your own rider', icon: Package, onClick: () => { patchOrder(app.store, o.id, { lane: 'done', scan: 'Handed over without a courier', mode: 'paid', paidBy: o.mode === 'paid' ? o.paidBy : 'cash', tone: undefined, kind: undefined }); app.toast(`#${o.id} is handed over and paid`, { undo: undoTo({ scan: o.scan }) }); } },
    { label: 'Report a problem', icon: Ticket, to: 'ticket-new', p: { o: o.id } },
    !over && o.lane !== 'done' && due(o) > 0 && { label: 'Mark as paid', icon: Wallet, onClick: () => app.open(<PaidSheet o={o} />) },
    { label: 'Copy the order link', icon: Copy, onClick: () => app.toast('Link copied') },
    !over && !gone && !o.lock && { label: 'Archive', sub: 'Find it again under Archived', icon: Archive, onClick: () => { putAway(app.store, o); app.toast(`#${o.id} archived`, { undo: undoTo({ was: undefined, when: undefined }) }); } },
    o.lane === 'archived' && { label: 'Bring it back to the board', icon: Undo2, onClick: () => { bringBack(app.store, o); app.toast(`#${o.id} is open again`); } },
    o.track && o.lane === 'dispatch' && { label: 'Cancel the booking', sub: 'The order goes back to Book', tone: 'stop', icon: Scissors, onClick: () => { act.move(app.store, o.id, 'book', { track: undefined, say: 'Booking cancelled' }); app.toast('Booking cancelled with the courier'); } },
    gone && o.track && o.kind !== 'back' && { label: 'Ask the courier to return it', sub: `${c} has the parcel, so it cannot be cancelled any more`, icon: Undo2, onClick: () => app.open(<ConfirmSheet title={`Ask ${c} to return #${o.id}?`} yes="Ask for it back" onYes={() => { patchOrder(app.store, o.id, { lane: 'problem', kind: 'back', tone: 'stop', say: 'Coming back, you asked for it' }); app.toast(`${c} brings it back`); }}>{o.name} will not get the parcel. You pay the courier for both ways.</ConfirmSheet>) },
    o.lane === 'done' && o.track && { label: 'Arrange a return', sub: 'It is delivered, so it cannot be cancelled any more', icon: Undo2, to: 'ticket-new', p: { o: o.id } },
    (open || o.lane === 'dispatch') && !o.lock && { label: 'Cancel order', tone: 'stop', icon: AlertTriangle, onClick: () => askCancel(app, o) },
  ]} />);
}
export function OrderBody({ o, two }) {
  const [tab, setTab] = useState('o');
  if (two) {
    return (
      <div className="w21" style={{ alignItems: 'start' }}>
        <div className="stack"><div className="card"><OrderTop o={o} big /></div><div className="card"><Items o={o} /></div><div className="card"><MoneyTab o={o} /></div></div>
        <div className="stack"><div className="card"><Customer o={o} /></div>{o.track && <div className="card"><Delivery o={o} /></div>}<div className="card"><Extra o={o} /></div><div className="card"><Activity o={o} /></div></div>
      </div>
    );
  }
  return (
    <>
      <OrderTop o={o} />
      <div className="osticky"><Tabs value={tab} onChange={setTab} items={[{ id: 'o', label: 'Overview' }, { id: 'm', label: 'Money' }, { id: 'a', label: 'Activity' }]} /></div>
      {tab === 'o' && <><Items o={o} /><Delivery o={o} /><Customer o={o} /><Extra o={o} /></>}
      {tab === 'm' && <MoneyTab o={o} />}
      {tab === 'a' && <Activity o={o} />}
    </>
  );
}
export function OrderPage({ id = '61676' }) {
  const app = useApp();
  const s = useShop();
  const o = order(s, id);
  const q = s.orders.filter((x) => x.lane === o.lane);
  const i = q.findIndex((x) => x.id === o.id);
  const step = (d) => { const n = q[i + d]; if (n) app.go('order', { id: n.id }, { replace: true }); };
  return (
    <Screen title={<span className="code" style={{ fontSize: 27 }}>#{o.id}</span>} sub={`${o.shop === 'kids' ? 'Meher Kids' : 'Meher Lane'} · ${o.age === 'now' ? 'just now' : `${o.age} ago`}`} flush={!app.wide} paper={!app.wide} stub={!app.wide}
      actions={<><IconBtn sm icon={ChevronUp} label="Previous order" disabled={i < 1} onClick={() => step(-1)} /><IconBtn sm icon={ChevronDown} label="Next order" disabled={i >= q.length - 1} onClick={() => step(1)} /><IconBtn sm icon={MoreVertical} label="More" onClick={() => orderMenu(app, o)} /></>}
      foot={<OrderStub o={o} />}>
      <OrderBody o={o} two={app.wide} key={o.id} />
    </Screen>
  );
}
/** The same order beside the table on a laptop. */
export function OrderPane({ id, onClose }) {
  const app = useApp();
  const s = useShop();
  const o = order(s, id);
  return (
    <aside className="opane">
      <header className="hd" style={{ paddingLeft: 20, paddingRight: 8, minHeight: 60 }}><div className="hd-t"><b className="code" style={{ fontSize: 27 }}>#{o.id}</b><span>{o.lane === 'archived' ? 'Archived' : o.lane === 'cancelled' ? 'Cancelled' : STOPS[standing(o).at]} · {o.age === 'now' ? 'just now' : `${o.age} ago`}</span></div>
        <Btn size="sm" kind="quiet" onClick={() => app.go('order', { id })}>Full page</Btn><IconBtn sm icon={MoreVertical} label="More" onClick={() => orderMenu(app, o)} /><IconBtn sm icon={X} label="Close" onClick={onClose} /></header>
      <div className="opane-b" data-scroll2><OrderBody o={o} key={o.id} /></div>
      <div className="ft stub"><OrderStub o={o} pane /></div>
    </aside>
  );
}

/* ------------------------------------------------------------- edit order */
export function ProductSheet({ onPick, title = 'Add a product' }) {
  const [q, setQ] = useState('');
  const list = PRODUCTS.filter((p) => `${p.title} ${p.variant} ${p.sku}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet title={title} full flush>
      <div style={{ padding: '0 16px 10px' }}><Search placeholder="Name, colour or code" value={q} onChange={setQ} auto /></div>
      {list.map((p) => { const free = p.on - p.held; return (
        <button type="button" key={p.id} className="li li-sep lead" disabled={free < 1} style={free < 1 ? { opacity: 0.62 } : null} onClick={() => onPick(p.id)}>
          <Thumb p={p} size={48} /><span className="grow"><span className="li-t" style={{ display: 'block' }}>{p.title}</span><span className="li-s" style={{ display: 'block' }}>{p.variant}</span></span>
          <span className="r"><Money v={p.price} size={21} /><span className={`t-sm b6 ${free < 1 ? 'c-stop' : free < 10 ? 'c-wait' : 'muted'}`} style={{ display: 'block' }}>{free < 1 ? 'Sold out' : `${free} ready`}</span></span>
        </button>
      ); })}
    </Sheet>
  );
}
export function OrderEdit({ id = '61676', tab: t0 = 'items' }) {
  const app = useApp();
  const s = useShop();
  const o = order(s, id);
  const [tab, setTab] = useState(t0);
  const [items, setItems] = useState(o.items);
  const [off, setOff] = useState(o.off || 0);
  const [city, setCity] = useState(o.city);
  const [area, setArea] = useState(o.area);
  const st0 = o.street || who(o).street; const [street, setStreet] = useState(st0);
  const bad = o.kind === 'address'; const pay = (t) => (o.mode === 'paid' || t <= o.adv ? 'nothing to collect' : `courier collects Rs ${fmt(t - o.adv)}`);
  /* What the rider still needs, said field by field. */
  const noStreet = bad && street === st0 && !/street|block|lane|road/i.test(street) && 'The street is missing, for example Street 4';
  const noArea = bad && area === o.area && (!area ? 'The area is missing, for example Clifton Block 4' : /block|unit|\/\d/i.test(area) ? 'The rider could not find this. Add a shop or mosque nearby' : 'The block or sector is missing, for example Block C');
  const sub = items.reduce((a, [p, q]) => a + prod(p).price * q, 0);
  const ship = sub >= 6000 ? 0 : 250;
  const total = sub - off + ship;
  const same = JSON.stringify(items) === JSON.stringify(o.items) && off === (o.off || 0) && city === o.city && area === o.area && street === st0;
  const set = (p, q) => setItems(items.map((x) => (x[0] === p ? [p, q] : x)).filter((x) => x[1] > 0));
  const save = () => {
    const fix = bad && area;
    patchOrder(app.store, id, { items, off, sub, ship, total, city, street, area: area || o.area, courier: city === o.city ? o.courier : bestFor(city), ...(fix ? { lane: o.was || 'book', was: undefined, kind: undefined, tone: undefined, say: 'Address fixed just now' } : {}) });
    app.back(); app.toast(fix ? (o.was === 'confirm' ? 'Address fixed. It waits for a yes' : 'Address fixed. Ready to book') : `Saved, ${pay(total)}`);
  };
  return (
    <Screen title="Edit order" sub={`#${o.id} · ${o.name}`} under={<Tabs value={tab} onChange={setTab} items={[{ id: 'items', label: 'Items' }, { id: 'address', label: 'Address' }]} />}
      foot={<Btn kind="go" full disabled={same || !items.length || (bad && !area.trim())} onClick={save}>{same ? (bad ? 'Add what is missing' : 'Nothing changed yet') : bad && !area.trim() ? 'Add the area' : `Save · ${pay(total)}`}</Btn>}>
      <div style={{ height: 8 }} />
      {tab === 'items' ? (
        <div className="w21">
          <div className="card">
            {items.map(([p, q]) => { const x = prod(p); return (
              <div className="li lead" key={p} style={{ flexWrap: 'wrap' }}>
                <Thumb p={x} size={52} />
                <span className="grow"><span className="li-t" style={{ display: 'block' }}>{x.title}</span><span className="li-s" style={{ display: 'block' }}>{x.variant} · Rs {fmt(x.price)}</span></span>
                <Stepper v={q} set={(v) => set(p, v)} />
              </div>
            ); })}
            <div style={{ padding: 12, boxShadow: '0 -1px 0 var(--line)' }}><Btn full icon={Plus} kind="soft" onClick={() => app.open(<ProductSheet onPick={(p) => { app.close(); setItems(items.some((x) => x[0] === p) ? items.map((x) => (x[0] === p ? [p, x[1] + 1] : x)) : [...items, [p, 1]]); }} />)}>Add a product</Btn></div>
          </div>
          <div className="card"><div className="card-b" style={{ paddingTop: 14 }}>
            <Choose label="Discount" value={off} onChange={setOff} hint="You can give up to Rs 500 on this order" options={[{ id: 0, label: 'No discount' }, { id: 200, label: 'Rs 200 off' }, { id: 350, label: 'Rs 350 off' }, { id: 500, label: 'Rs 500 off' }]} />
            <div className="row between mt12" style={{ minHeight: 30 }}><span className="muted">Items</span><Money v={sub} size={20} /></div>
            {off ? <div className="row between" style={{ minHeight: 30 }}><span className="muted">Discount</span><Money v={-off} size={20} /></div> : null}
            <div className="row between" style={{ minHeight: 30 }}><span className="muted">Delivery</span>{ship ? <Money v={ship} size={20} /> : <b className="c-go">Free</b>}</div>
            <div className="row between" style={{ marginTop: 8, paddingTop: 10, boxShadow: '0 -1px 0 var(--line)' }}><b className="b8">New total</b><span className="row base g8">{total !== o.total && <s className="muted"><Money v={o.total} size={20} /></s>}<Money v={total} size={32} /></span></div>
          </div></div>
        </div>
      ) : (
        <div className="w2">
          {o.kind === 'address' && <Note tone="wait"><b>{o.say}.</b> Red is what the rider still needs. Ask {o.name.split(' ')[0]} on the chat or call.</Note>}
          <div className="card"><div className="card-b col g16" style={{ paddingTop: 16 }}>
            <Field label="Name" value={o.name} /><Field label="Phone" value={o.phone} mode="tel" />
            <div className={noStreet ? 'od-red' : undefined}><Field label="House and street" value={street} onChange={setStreet} hint={noStreet || undefined} /></div><div className={noArea ? 'od-red' : undefined}><Field label="Area" value={area} onChange={setArea} hint={noArea || undefined} /></div>
            <Choose label="City" value={city} onChange={setCity} options={Object.entries(CITY).map(([k, v]) => ({ id: k, label: v, lead: <Code size={26}>{k}</Code>, trail: <span className="t-sm muted">{COURIERS[bestFor(k)].name} {RATES[k][bestFor(k)]}%</span> }))} hint={`Best courier here: ${COURIERS[bestFor(city)].name}, ${RATES[city][bestFor(city)]}% delivered`} />
          </div></div>
        </div>
      )}
    </Screen>
  );
}
