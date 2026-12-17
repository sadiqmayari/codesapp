import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCheck, ChevronDown, FileText, MessageCircle, MoreVertical, Phone, Plus, Settings2, ShoppingCart } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Chips, City, Courier, Empty, Field, IconBtn, Link, Money, Note, Options, Row, Screen, Sheet, Slip, Stepper, Tag, Thumb, fmt, useApp, useShop } from '../../kit/index.jsx';
import { CITY, COURIERS, PRODUCTS, RATES, bestFor, prod, trackNo, who } from '../../data/shop.js';
import { CourierSheet, LabelSheet } from '../orders/board.jsx';
import { ProductSheet } from '../orders/order.jsx';
import { CARTS, REPS, cartSum, orderOf, patchTix, reps, tix } from './data.js';
import { toChat } from './tickets.jsx';

const names = (l) => l.map(([p, n]) => `${n > 1 ? `${n} ` : ''}${prod(p).title.toLowerCase()}`).join(', ');
const last = (p) => ({ pyjama: 'pyjama', blocks: 'blocks' }[p] || prod(p).title.split(' ').pop());

/** One way of the road. The item itself travels along the line. */
function Lane({ items, at, say, back, tone, done }) {
  const here = Math.min(96, Math.max(4, at));
  return (
    <span className={`hp-ln ${back ? 'back' : ''}`} data-tone={tone || (done || at >= 100 ? 'go' : undefined)}>
      <span className="row g8"><b className="b7">{back ? 'Old one back' : 'New one out'}</b><span className="t-sm cut end hp-ls">{say}</span></span>
      <span className="hp-rd" style={{ '--p': `${here}%` }} role="img" aria-label={`${back ? 'Coming back' : 'Going out'}, ${at} percent of the way`}><i className="a">{back ? 'Shop' : 'Shop'}</i><u><em><Thumb p={prod(items[0][0])} size={36} />{back ? <ArrowLeft size={13} strokeWidth={3.2} /> : <ArrowRight size={13} strokeWidth={3.2} />}</em></u><i className="b">Home</i></span>
    </span>
  );
}
function TrackRep({ r }) {
  const app = useApp();
  return <Sheet title={`${COURIERS[r.courier].name} ${r.track}`} sub={`${r.name}, ${CITY[r.city]}`} foot={<Btn full onClick={() => { app.close(); app.toast(`Tracking link sent to ${r.name.split(' ')[0]}`); }}>Send the link to {r.name.split(' ')[0]}</Btn>}><ol className="scans"><li className="now"><b>{r.outSay}</b><span>{CITY[r.city]}</span></li><li><b>Picked up</b><span>Lahore</span></li><li><b>Booked from a ticket</b><span>CodesApp</span></li></ol></Sheet>;
}
export function Replacements({ f: f0 = 'on' }) {
  const app = useApp();
  const s = useShop();
  const [f, setF] = useState(f0); const [asked, setAsked] = useState([]);
  const all = reps(s);
  const F = { on: (r) => !r.done, late: (r) => r.late >= 10, done: (r) => r.done };
  const list = all.filter(F[f]).sort((a, b) => (b.late || 0) - (a.late || 0));
  const gone = all.filter(F.late);
  return (
    <Screen head="orders" actions={<IconBtn icon={Plus} label="Send a replacement" to="replacement-new" />}>
      <Chips items={[{ id: 'on', label: 'On the road', n: all.filter(F.on).length }, { id: 'late', label: 'Old one missing', n: gone.length }, { id: 'done', label: 'Both done' }]} value={f} onChange={setF} />
      {list.length ? <div className="hp-reps">{list.map((r) => (
        <Slip key={r.id} tone={r.late ? 'stop' : undefined} onOpen={() => app.open(<TrackRep r={r} />)} stub={r.late ? <><span className="grow t-sm b6 c-stop">{asked.includes(r.id) ? `Asked ${COURIERS[r.courier].name} just now` : `${r.late} days, old ${last(r.take[0][0])} still not here`}</span>{asked.includes(r.id) ? <CheckCheck size={21} className="c-go" /> : <><IconBtn sm paper icon={Phone} label={`Call ${r.name}`} to="call" p={{ name: r.name }} /><Btn size="sm" kind="ink" onClick={() => { setAsked([...asked, r.id]); app.toast(`${COURIERS[r.courier].name} is asked to pick it up`, { undo: () => setAsked(asked) }); }}>Ask {COURIERS[r.courier].name}</Btn></>}</>
          : r.done ? <><CheckCheck size={20} className="c-go" /><span className="grow t-sm b6">Finished, the ticket is closed</span></> : <><Courier k={r.courier} /><span className="grow t-sm code" style={{ fontSize: 17, letterSpacing: '.03em' }}>{r.track}</span><Btn size="sm" icon={FileText} onClick={() => app.open(<LabelSheet o={{ ...r, id: r.id, items: r.give, total: 0, mode: 'cod', area: '', phone: who(r).phone, shop: 'lane' }} />)}>Label</Btn></>}>
          <span className="row g8"><span className="code" style={{ fontSize: 20 }}>#{r.id}</span>{!r.take && <Tag>Only the missing item</Tag>}</span>
          <span className="row g12" style={{ margin: '7px 0 12px' }}><City c={r.city} /><span className="grow"><b className="b7 cut" style={{ display: 'block', fontSize: 17, lineHeight: 1.2 }}>{r.name}</b><span className="t-sm muted cut" style={{ display: 'block' }}>{names(r.give).replace(/^./, (x) => x.toUpperCase())}</span></span><span className="collect"><i>COLLECT</i><Money v={r.cash || 0} size={25} /></span></span>
          <Lane items={r.give} at={r.out} say={r.outSay} />
          {r.take && <Lane items={r.take} at={100 - r.back} say={r.backSay} back tone={r.late ? 'stop' : r.back ? undefined : 'off'} done={r.back >= 100} />}
        </Slip>
      ))}</div> : <Empty icon={CheckCheck} title={f === 'late' ? 'Nothing is missing' : 'Nothing on the road'} action={<Btn to="tickets">See the tickets</Btn>}>Replacements start from a ticket.</Empty>}
    </Screen>
  );
}

/* ------------------------------------------------- book the right item */
export function ReplacementNew({ t: tid, o: oid, kind: k0 }) {
  const app = useApp();
  const s = useShop();
  const t = tix(s).find((x) => x.id === tid) || tix(s).find((x) => x.o === oid) || (!oid && tix(s)[0]);
  const o = orderOf(s, oid || t?.o) || orderOf(s, '61479');
  const first = t?.item || o.items[0][0];
  const [k, setK] = useState(k0 || (t && ['missing'].includes(t.kind) ? 'send' : 'swap'));
  const [give, setGive] = useState([[first, 1]]); const [take, setTake] = useState([[first, 1]]);
  const [cr, setCr] = useState(bestFor(o.city)); const [pay, setPay] = useState('0'); const [own, setOwn] = useState(''); const [adr, setAdr] = useState([o.street || who(o).street, o.area].filter(Boolean).join(', ')); const [edit, setEdit] = useState(false);
  const swap = k === 'swap';
  const val = (l) => l.reduce((a, [p, n]) => a + prod(p).price * n, 0);
  const diff = Math.max(0, val(give) - val(take));
  const cash = pay === 'diff' ? diff : pay === 'own' ? +own.replace(/\D/g, '') || 0 : 0;
  const short = give.find(([p, n]) => prod(p).on - prod(p).held < n);
  const set = (l, f, p, n) => f(n ? l.map((x) => (x[0] === p ? [p, n] : x)) : l.filter((x) => x[0] !== p));
  const ok = give.length && (!swap || take.length) && !short && (pay !== 'own' || cash);
  const book = () => {
    const id = `${o.id}-R1`; const track = trackNo(cr);
    app.store.set((x) => ({ reps: [{ id, o: o.id, name: o.name, city: o.city, kind: k, give, take: swap ? take : null, courier: cr, track, out: 4, outSay: 'Booked just now', back: 0, backSay: 'The rider takes it at the door', cash }, ...reps(x).filter((y) => y.id !== id)] }));
    if (t) patchTix(app.store, t.id, { st: 'doing', who: t.who || app.me.who, left: Math.max(t.left, 20), log: [[`${swap ? 'New one' : 'Missing item'} booked with ${COURIERS[cr].name}`, 'Just now'], ...t.log] });
    app.go('replacements', {}, { replace: true }); app.toast(`Booked with ${COURIERS[cr].name}. ${o.name.split(' ')[0]} got the tracking link`);
  };
  const lines = (l, f) => l.map(([p, n]) => <div key={p} className="li hp-it" style={{ '--inset-l': '74px' }}><Thumb p={prod(p)} size={46} /><span className="grow"><span className="li-t cut" style={{ display: 'block' }}>{prod(p).title}</span><span className={`li-s ${f === setGive && prod(p).on - prod(p).held < n ? 'c-stop b6' : ''}`}>{prod(p).variant}{f === setGive ? `, ${Math.max(0, prod(p).on - prod(p).held)} free` : ''}</span></span><Stepper v={n} min={0} max={9} set={(v) => set(l, f, p, v)} /></div>);
  const add = (l, f, title) => <Link onClick={() => app.open(<ProductSheet title={title} onPick={(p) => { app.close(); const id = p.id || p; if (!l.some((x) => x[0] === id)) f([...l, [id, 1]]); }} />)}><Plus size={17} /> Add</Link>;
  return (
    <Screen title="Send it right" sub={`${o.name}, order #${o.id}${t ? `, ticket ${t.id}` : ''}`}
      foot={<Btn kind="go" full disabled={!ok} onClick={book}>{!give.length ? 'Add what goes out' : short ? `${prod(short[0]).title} is sold out` : swap && !take.length ? 'Add what comes back' : pay === 'own' && !cash ? 'Type the amount' : `Book · ${cash ? `collect Rs ${fmt(cash)}` : 'nothing to collect'}${swap ? ` · bring back ${take.reduce((a, x) => a + x[1], 0)}${take.length === 1 ? ` ${last(take[0][0])}` : ''}` : ''}`}</Btn>}>
      <div className="hp-rn"><div className="stack">
        <Options cols value={k} onChange={setK} options={[{ id: 'send', label: 'Only the missing item', sub: 'Nothing comes back' }, { id: 'swap', label: 'New out, old back', sub: 'At the same door' }]} />
        <Card title="Goes out" pad={false} link={add(give, setGive, 'What goes out?')}>{lines(give, setGive)}{!give.length && <p className="muted" style={{ padding: '0 16px 16px' }}>Nothing yet.</p>}</Card>
        {swap && <Card title="Comes back" pad={false} link={add(take, setTake, 'What comes back?')}>{lines(take, setTake)}<p className="t-sm muted" style={{ padding: '2px 16px 14px' }}>The rider only hands over the new one when he gets the old one.</p></Card>}
      </div><div className="stack">
        <Card title="Courier" pad={false}><button type="button" className="li" onClick={() => app.open(<CourierSheet o={{ ...o, courier: cr }} onPick={(x) => { setCr(x); app.close(); }} />)}><Courier k={cr} big /><span className="grow"><span className="li-t">{RATES[o.city]?.[cr]}% delivered</span><span className="li-s" style={{ display: 'block' }}>in {CITY[o.city]}, about {COURIERS[cr].days} days</span></span><ChevronDown size={20} className="muted" /></button>
          {edit ? <div className="p16"><Field label="Address" area={2} value={adr} onChange={setAdr} /></div> : <Row lead={<City c={o.city} size={30} />} title={adr} sub={`${CITY[o.city]}, same as the order`} trail={<Link onClick={() => setEdit(true)}>Change</Link>} still />}</Card>
        <Card title="Collect at the door"><Options value={pay} onChange={setPay} options={[{ id: '0', label: 'Nothing', sub: 'Our mistake, our cost' }, ...(swap && diff ? [{ id: 'diff', label: `The difference, Rs ${fmt(diff)}` }] : []), { id: 'own', label: 'Another amount', sub: 'For example the delivery, Rs 250' }]} />{pay === 'own' && <div className="mt12"><Field label="Rupees" value={own} onChange={setOwn} mode="numeric" placeholder="250" /></div>}</Card>
      </div></div>
    </Screen>
  );
}

/* ------------------------------------------------------- left their cart */
const Sent = ({ n, stop }) => <span className="hp-dots" role="img" aria-label={stop ? 'No reminders' : `${n} of 3 reminders sent`}>{[0, 1, 2].map((i) => <i key={i} className={i < n ? 'on' : ''} />)}</span>;
export function Abandoned({ f: f0 = 'all' }) {
  const app = useApp();
  const s = useShop();
  const [f, setF] = useState(f0); const [open, setOpen] = useState(false);
  const gone = s.cartsGone || []; const left = CARTS.filter((c) => !gone.includes(c.id));
  const fit = { all: () => true, pay: (c) => /payment/.test(c.step), cost: (c) => /cost/.test(c.step), adr: (c) => /address/.test(c.step) }[f];
  const list = left.filter(fit); const hot = list.filter((c) => c.hot); const rest = list.filter((c) => !c.hot);
  const total = 61300;
  const order = (c) => { const id = `cart-${c.id}`; if (!s.chats.some((x) => x.id === id)) app.store.set((x) => ({ chats: [...x.chats, { id, name: c.name, city: c.city, ch: 'wa', at: c.ago, wait: 0, unread: 0, win: 0, closed: true, buys: 0, back: 0, ltv: 0, last: 'Left a cart', msgs: [], draft: { name: c.name, phone: who(c).phone, street: '', area: '', city: c.city, items: c.items } }] })); app.go('new-order', { chat: id }); };
  const hide = (c) => { app.store.set({ cartsGone: [...gone, c.id] }); app.toast(`No more reminders to ${c.name.split(' ')[0]}`, { undo: () => app.store.set({ cartsGone: gone }) }); };
  const dots = (c) => app.open(<ActionSheet title={c.name} items={[{ label: 'Open the chat', icon: MessageCircle, onClick: () => toChat(app, c) }, { label: 'Stop the reminders', sub: 'And take it off this list', icon: Check, onClick: () => hide(c) }]} />);
  const big = (c) => (
    <article key={c.id} className="card hp-hot">
      <div className="row g12 top"><span className="grow"><span className="row g8"><b className="t-xl b8 cut">{c.name}</b><Tag tone="wait">{c.ago} ago</Tag></span><span className="muted">{CITY[c.city]}. {c.step}</span></span><Money v={cartSum(c)} size={32} /></div>
      <div className="row g8 hp-ci">{c.items.map(([p, n]) => <span key={p}><Thumb p={prod(p)} size={54} /><b className="t-sm b6">{n > 1 ? `${n} × ` : ''}{prod(p).title}</b></span>)}</div>
      <div className="row g8 t-sm"><Sent n={c.sent} /><span className="muted">{c.next}{c.read ? ', the last one was read' : ''}</span></div>
      <div className="row g8"><Btn kind="ink" icon={Phone} grow to="call" p={{ name: c.name }}>Call</Btn><Btn icon={MessageCircle} grow onClick={() => toChat(app, c)}>Chat</Btn><IconBtn paper icon={ShoppingCart} label={`Make the order for ${c.name}`} onClick={() => order(c)} /></div>
    </article>
  );
  return (
    <Screen head="orders" actions={app.role === 'owner' ? <IconBtn icon={Settings2} label="Reminders" to="templates" /> : null}>
      <Chips items={[{ id: 'all', label: 'All', n: 14 - gone.length }, { id: 'cost', label: 'At delivery cost' }, { id: 'adr', label: 'At the address' }, { id: 'pay', label: 'At payment' }]} value={f} onChange={setF} />
      <div className="hp-cw">
        <section className="card hp-won"><span className="t-sm b6">Waiting in carts</span><Money v={total - gone.reduce((a, id) => a + cartSum(CARTS.find((c) => c.id === id)), 0)} size={46} /><p className="t-sm"><b>64 carts</b> came back in the last 30 days and brought <b className="nw">Rs 246,800</b></p></section>
        <div className="stack">
          {hot.length > 0 && <><h2 className="hp-h">Call now, they just left</h2><div className={`hp-hots ${hot.length > 1 ? 'two' : ''}`}>{hot.map(big)}</div></>}
          {rest.length > 0 && <><h2 className="hp-h">Earlier</h2><section className="card">{rest.map((c) => (
            <div key={c.id} className="hp-c"><button type="button" onClick={() => toChat(app, c)}><Avatar name={c.name} /><span className="grow"><span className="row g8"><b className="li-t cut">{c.name}</b><span className="t-sm muted end nw">{c.ago}{/h$/.test(c.ago) ? ' ago' : ''}</span></span><span className="t-sm cut" style={{ display: 'block' }}>{names(c.items).replace(/^./, (x) => x.toUpperCase())}</span><span className="row g8 t-sm muted" style={{ marginTop: 2 }}>{!c.stop && <Sent n={c.sent} />}<span className={`cut ${c.stop ? 'c-stop' : ''}`}>{c.next}</span></span></span><Money v={cartSum(c)} size={21} /></button><IconBtn icon={MoreVertical} label={`More for ${c.name}`} onClick={() => dots(c)} /></div>
          ))}{f === 'all' && !open && <div className="c p8"><Link onClick={() => { setOpen(true); app.note('6 older carts'); }}>Show 6 older</Link></div>}</section></>}
          {!list.length && <Empty icon={ShoppingCart} title="Nobody stopped here">{''}</Empty>}
        </div>
      </div>
    </Screen>
  );
}
