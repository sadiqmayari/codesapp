import { useState } from 'react';
import { BadgeCheck, Ban, ChevronRight, Copy, Image, Mail, MapPin, MessageCircle, MoreVertical, Pencil, Phone, Plus, ShoppingBag, Ticket, X } from 'lucide-react';
import { ActionSheet, Avatar, Btn, Card, Channel, Chip, Choose, City, Code, Collect, Field, IconBtn, Link, Money, Note, Options, PickSheet, Route, Row, Screen, Seg, Sheet, Stepper, Tabs, Tag, Thumb, Toggle, fmt, useApp, useShop } from '../../kit/index.jsx';
import { CITY, COURIERS, RATES, act, bestFor, chat, order, prod } from '../../data/shop.js';
import { STOPS } from '../../kit/index.jsx';
import { standing } from '../orders/board.jsx';
import { ProductSheet } from '../orders/order.jsx';

/* --------------------------------------------------------------- customer */
const OLD = [{ id: '60912', when: 'October', t: '2 × Ajrak cushion cover', v: 2150, at: 4 }, { id: '60104', when: 'August', t: '1 × Linen kurta, 2 × Mug', v: 5750, at: 4 }];
export function CustomerBody({ c, pane }) {
  const app = useApp();
  const s = useShop();
  const [tab, setTab] = useState('o');
  const [shopTags, setShopTags] = useState(['cod', 'lahore']);
  const [tags, setTags] = useState(['Wedding', c.buys > 2 ? 'Repeat buyer' : 'From an ad']);
  const o = c.order && s.orders.find((x) => x.id === c.order);
  const orders = (
    <>
      {o && <Row lead={<City c={o.city} size={28} />} title={<>#{o.id} · {STOPS[standing(o).at]}</>} trail={<Money v={o.total} size={21} />} to="order" p={{ id: o.id }}><Route {...standing(o)} style={{ marginTop: 6, maxWidth: 190 }} /></Row>}
      {c.buys > 1 && OLD.map((x) => <Row key={x.id} lead={<City c={c.city} size={28} />} title={<>#{x.id} · Delivered</>} sub={`${x.t} · ${x.when}`} trail={<Money v={x.v} size={21} />} to="order" p={{ id: '61479' }} />)}
      {!o && !c.buys && <p className="muted" style={{ padding: '4px 16px 16px' }}>No orders yet.</p>}
    </>
  );
  return (
    <div className={pane ? '' : 'cust'}>
      <div className="cust-h">
        <Avatar name={c.name} size="l" ch={c.ch} />
        <div className="grow"><h2 className="t-xl b8">{c.name}</h2><span className="muted">{CITY[c.city]} · customer since {c.buys > 1 ? 'August' : 'today'}</span>
          {c.back > 0 && <div className="mt4"><Tag tone="wait">{c.back} of {c.buys} came back</Tag></div>}</div>
      </div>
      <div className="row g8" style={{ padding: '0 16px 14px' }}>
        {!pane && <Btn size="sm" grow icon={MessageCircle} to="chat" p={{ id: c.id }}>Chat</Btn>}<Btn size="sm" grow icon={Phone} to="call" p={{ name: c.name }}>Call</Btn><Btn size="sm" grow icon={ShoppingBag} to="new-order" p={{ chat: c.id }}>Order</Btn>
      </div>
      <div className="cust-n"><div><span className="code">{c.buys}</span>orders</div><div><span className="code">{c.ltv ? fmt(c.ltv) : '0'}</span>rupees kept</div><div><span className="code">{c.back}</span>came back</div></div>
      <Tabs value={tab} onChange={setTab} items={[{ id: 'o', label: 'Orders' }, { id: 'd', label: 'Details' }, { id: 'n', label: 'Notes', n: 2 }, { id: 'm', label: 'Photos' }]} />
      {tab === 'o' && <div>{orders}
        <div className="osec-h" style={{ padding: '8px 16px 0' }}><h3 className="h">Your tags</h3></div>
        <div className="row wrap g8" style={{ padding: '0 16px 18px' }}>{tags.map((t) => <button type="button" key={t} className="chip sm" onClick={() => setTags(tags.filter((x) => x !== t))}>{t} <X size={15} className="muted" /></button>)}<button type="button" className="chip sm" onClick={() => app.open(<PickSheet title="Add a tag" options={['VIP', 'Wholesale', 'Gift buyer']} onPick={(v) => { setTags([...new Set([...tags, v])]); app.close(); }} />)}><Plus size={16} /> Tag</button></div>
        <div className="osec-h" style={{ padding: '0 16px' }}><h3 className="h">Tags in Shopify</h3></div>
        <div className="row wrap g8" style={{ padding: '0 16px 18px' }}>{shopTags.map((t) => <button type="button" key={t} className="chip sm" onClick={() => setShopTags(shopTags.filter((x) => x !== t))}>{t} <X size={15} className="muted" /></button>)}<button type="button" className="chip sm" onClick={() => app.open(<PickSheet title="Add a tag in Shopify" options={['newsletter', 'wholesale', 'black list']} onPick={(v) => { setShopTags([...new Set([...shopTags, v])]); app.close(); }} />)}><Plus size={16} /> Tag</button></div>
      </div>}
      {tab === 'd' && <div>
        <Row title="0361 ••• 1676" sub="Phone" trail={<IconBtn sm icon={Copy} label="Copy" onClick={() => app.toast('Phone copied')} />} still />
        <Row title="House 41, Street 9, DHA Phase 5" sub={CITY[c.city]} wrap trail={<IconBtn sm icon={Pencil} label="Edit" />} still />
        <Row title="Add an email" sub="For the invoice" icon={Mail} onClick={() => app.open(<EmailSheet name={c.name} />)} />
        <Row title="Came from" val="Ad: Winter shawls" still /><Row title="Also writes on" trail={<span className="row g6"><Channel k="wa" /><Channel k="ig" /></span>} still />
        <Toggle title="May get offers" sub="Turns off by itself when they write STOP" on />
        <Row title="Full profile" sub="Every chat, order, call and ticket in one line of time" to="contacts" />
      </div>}
      {tab === 'n' && <div style={{ padding: 16 }} className="col g12"><div className="mnote" style={{ margin: 0, maxWidth: 'none' }}><span><b>Sana</b> Wedding on Saturday. Wants it before Friday.<small>Today 10:38</small></span></div><div className="mnote" style={{ margin: 0, maxWidth: 'none' }}><span><b>Hamza</b> Prefers a call after 5 pm.<small>18 October</small></span></div><Btn icon={Plus} full>Write a note</Btn></div>}
      {tab === 'm' && <div className="grid3" style={{ padding: 16 }}>{['shawl', 'lamp', 'mug', 'cushion'].map((p) => <Thumb key={p} p={prod(p)} size={104} />)}</div>}
    </div>
  );
}
export function CustomerPage({ id = 'ayesha' }) {
  const app = useApp();
  const s = useShop();
  const c = chat(s, id);
  return (
    <Screen title="Customer" sub={c.name} flush paper actions={<IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title={c.name} items={[{ label: 'Open a ticket', icon: Ticket, to: 'ticket-new' }, { label: 'Merge with another contact' }, { label: 'Stop offers', icon: Ban }, { label: 'Block', tone: 'stop', icon: X }]} />)} />}>
      <div style={app.wide ? { maxWidth: 760 } : null}><CustomerBody c={c} /></div>
    </Screen>
  );
}

function EmailSheet({ name }) {
  const app = useApp(); const [v, setV] = useState('');
  const ok = /^\S+@\S+\.\S+$/.test(v);
  return <Sheet title="Email" sub={name} foot={<Btn kind="go" full disabled={!ok} onClick={() => { app.close(); app.toast('Email saved'); }}>{ok ? 'Keep it' : 'Type the whole address'}</Btn>}><Field label="Email" value={v} onChange={setV} mode="email" placeholder="name@example.com" /></Sheet>;
}

/* -------------------------------------------------------------- new order */
const SHOPS = { lane: ['Meher Lane', 'Shopify'], kids: ['Meher Kids', 'WooCommerce'] };
const CODES = { SHAWL10: 10, WELCOME5: 5 };
const WAY = { std: 'Delivery, 2 to 4 days', fast: 'Delivery, next day', none: 'They pick it up' };
function WaySheet({ sub, way, set }) {
  const app = useApp();
  return <Sheet title="How does it get there?" sub="Prices come from your online shop"><Options value={way} onChange={(v) => { set(v); app.close(); }} options={[{ id: 'std', label: WAY.std, sub: sub >= 6000 ? 'Free from Rs 6,000' : 'Rs 250' }, { id: 'fast', label: WAY.fast, sub: 'Rs 450, big cities only' }, { id: 'none', label: WAY.none, sub: 'No delivery price' }]} /></Sheet>;
}
/** Money or percent. Over the limit of the role it says who can do it. */
function OffSheet({ title = 'Discount', sub, off, set }) {
  const app = useApp();
  const [k, setK] = useState('rs'); const [v, setV] = useState(String(off || ''));
  const code = k === 'code' ? CODES[v.trim().toUpperCase()] : 0;
  const rs = k === 'rs' ? +v || 0 : Math.round(sub * (k === 'code' ? code || 0 : +v || 0) / 100); const pc = sub ? Math.round(rs / sub * 100) : 0;
  const cap = app.role === 'agent' ? 10 : 100; const over = pc > cap;
  return (
    <Sheet title={title} sub={cap < 100 ? `You can give up to ${cap}%` : title === 'Discount' ? 'On the whole order' : 'Only on this line'} foot={<>{off > 0 && <Btn onClick={() => { set(0); app.close(); }}>Remove</Btn>}<Btn kind="go" grow disabled={!rs || over} onClick={() => { set(rs); app.close(); }}>{over ? `${pc}% is over your limit` : rs ? `Take off Rs ${fmt(rs)}` : k === 'code' ? (v ? 'This code does not work' : 'Type the code') : 'Type an amount'}</Btn></>}>
      <div className="stack"><Seg value={k} onChange={(x) => { setK(x); setV(''); }} items={[{ id: 'rs', label: 'Rupees' }, { id: 'pc', label: 'Percent' }, ...(title === 'Discount' ? [{ id: 'code', label: 'Code' }] : [])]} />
        <Field label={k === 'rs' ? 'Amount' : k === 'pc' ? 'Percent' : 'Code from your shop'} placeholder={k === 'code' ? 'SHAWL10' : undefined} lead={k === 'rs' ? <b>Rs</b> : null} value={v} mode={k === 'code' ? 'text' : 'numeric'} onChange={(x) => setV(k === 'code' ? x.toUpperCase() : x.replace(/\D/g, ''))} />
        {rs > 0 && <p className="muted">{over ? 'Ask an admin to create this order, or give less.' : `The customer pays Rs ${fmt(sub - rs)} for the items.`}</p>}</div>
    </Sheet>
  );
}
function NoteSheet({ note, tags, done }) {
  const app = useApp();
  const [n, setN] = useState(note); const [t, setT] = useState(tags);
  return (
    <Sheet title="Note and tags" sub="Your team sees this. The customer does not." foot={<Btn kind="go" full onClick={() => { done(n.trim(), t); app.close(); }}>Keep it</Btn>}>
      <div className="stack"><Field area label="Note" value={n} onChange={setN} placeholder="For example: call before you come" />
        <div className="row wrap g8">{['Gift', 'Wedding', 'Call first', 'Fragile', 'Exchange'].map((x) => <Chip key={x} on={t.includes(x)} onClick={() => setT(t.includes(x) ? t.filter((y) => y !== x) : [...t, x])}>{x}</Chip>)}</div></div>
    </Sheet>
  );
}
export function NewOrder({ chat: cid, stamp: st0 }) {
  const app = useApp();
  const s = useShop();
  const c = cid ? chat(s, cid) : null;
  const d = c?.draft || (c ? { name: c.name, phone: '0361 ••• 1676', street: 'House 41, Street 9', area: 'DHA Phase 5', city: c.city, items: c.add ? [c.add] : [] } : { name: '', phone: '', street: '', area: '', city: 'LHE', items: [] });
  const cart = String(cid || '').startsWith('cart-'); const ai = !!c && !cart;
  const [items, setItems] = useState(d.items);
  const [name, setName] = useState(d.name); const [area, setArea] = useState(d.area); const [city, setCity] = useState(d.city);
  const [mode, setMode] = useState('cod'); const [adv, setAdv] = useState(1000); const [off, setOff] = useState(0); const [note, setNote] = useState(d.note || ''); const [tags, setTags] = useState([]); const [way, setWay] = useState('std'); const [cut, setCut] = useState({}); const [shop, setShop] = useState('lane');
  const [done, setDone] = useState(st0 ? '61713' : null);
  const sub = items.reduce((a, [p, q]) => a + prod(p).price * q - (cut[p] || 0), 0);
  const ship = !sub ? 0 : way === 'none' ? 0 : way === 'fast' ? 450 : sub >= 6000 ? 0 : 250; const total = sub - off + ship;
  const k = bestFor(city);
  const miss = !items.length ? 'Add a product' : !name ? 'Add a name' : !area ? 'Add the address' : null;
  const create = () => {
    const id = act.newOrder(app.store, { name, city, area, items, chat: cid, mode, adv: mode === 'adv' ? adv : 0 });
    if (c) { app.store.set((x) => ({ chats: x.chats.map((y) => (y.id === c.id ? { ...y, order: id } : y)) })); act.send(app.store, c.id, { k: 'order', o: id, who: app.me.who, pop: true }); }
    setDone(id);
    setTimeout(() => { if (c) app.back(); else app.go('order', { id }, { replace: true }); app.toast(`Order #${id} created${c ? ' and sent to the chat' : ''}`); }, app.still ? 0 : 1250);
  };
  const add = (p) => { app.close(); setItems(items.some((x) => x[0] === p) ? items.map((x) => (x[0] === p ? [p, x[1] + 1] : x)) : [...items, [p, 1]]); };
  return (
    <Screen title="New order" sub={cart ? `From the cart ${c.name} left` : c ? `From the chat with ${c.name}` : 'For any customer'} foot={<Btn kind="go" full disabled={!!miss || !!done} onClick={create}>{miss || <>Create order · {mode === 'paid' ? 'paid' : 'collect'} Rs {fmt(mode === 'adv' ? total - adv : total)}</>}</Btn>}>
      {done && <div className="stampw"><div className="stamp">Order #{done}</div></div>}
      {cart && <Note icon={BadgeCheck}><b>Filled in from the cart.</b> Ask for the address, it was not typed.</Note>}
      {ai && d.items.length > 0 && <Note icon={BadgeCheck}><b>Filled in from the chat.</b> Dotted fields were read by AI. Check them once.</Note>}
      <div className="w21">
        <div className="stack">
          <Card pad={false}><Row title={SHOPS[shop][0]} sub={`Order goes into ${SHOPS[shop][1]}`} val="Change" onClick={() => app.open(<PickSheet title="Which shop?" value={shop} options={Object.entries(SHOPS).map(([id, [label, x]]) => ({ id, label, sub: x }))} onPick={(v) => { setShop(v); app.close(); }} />)} /></Card>
          <Card title="Items" pad={false}>
            {items.map(([p, q]) => { const x = prod(p); return (
              <div className="li lead" key={p}><Thumb p={x} size={52} /><span className="grow"><span className="li-t" style={{ display: 'block' }}>{x.title}</span><span className="li-s" style={{ display: 'block' }}>Rs {fmt(x.price)} · {x.on - x.held} ready</span><button type="button" className="ct-cut" onClick={() => app.open(<OffSheet title={`Discount on ${x.title.toLowerCase()}`} sub={x.price * q} off={cut[p] || 0} set={(v) => setCut({ ...cut, [p]: v })} />)}>{cut[p] ? `Rs ${fmt(cut[p])} off` : 'Discount'}</button></span><Stepper v={q} set={(v) => setItems(items.map((y) => (y[0] === p ? [p, v] : y)).filter((y) => y[1] > 0))} /></div>
            ); })}
            <div style={{ padding: 12 }}><Btn full kind="soft" icon={Plus} onClick={() => app.open(<ProductSheet onPick={add} />)}>Add a product</Btn></div>
          </Card>
          <Card title="Deliver to">
            <div className="col g16">
              <div className="grid2"><Field label="Name" value={name} onChange={setName} ai={ai} /><Field label="Phone" value={d.phone} ai={ai} mode="tel" /></div>
              <Field label="House and street" value={d.street} ai={ai} placeholder="House 41, Street 9" /><Field label="Area" value={area} onChange={setArea} ai={ai} placeholder="DHA Phase 5" />
              <Choose label="City" value={city} onChange={setCity} ai={ai} options={Object.entries(CITY).map(([i, v]) => ({ id: i, label: v, lead: <Code size={26}>{i}</Code> }))} hint={`Goes with ${COURIERS[k].name}, ${RATES[city][k]}% delivered here`} />
            </div>
          </Card>
        </div>
        <div className="stack">
          <Card title="Payment">
            <div className="seg" role="tablist">{[['cod', 'On delivery'], ['adv', 'Part now'], ['paid', 'Paid']].map(([i, l]) => <button type="button" key={i} role="tab" aria-selected={mode === i} onClick={() => setMode(i)}>{l}</button>)}</div>
            {mode === 'adv' && <div className="mt12"><Field label="Received now" lead={<b>Rs</b>} value={String(adv)} mode="numeric" onChange={(v) => setAdv(Math.min(total - 1, +v.replace(/\D/g, '') || 0))} /></div>}
            <div className="col mt12">
              <div className="row between" style={{ minHeight: 30 }}><span className="muted">Items</span><Money v={sub} size={20} /></div>
              <button type="button" className="row between" style={{ minHeight: 44, width: '100%' }} onClick={() => app.open(<WaySheet sub={sub} way={way} set={setWay} />)}><span className="muted">{WAY[way]}</span><span className="row g6">{ship ? <Money v={ship} size={20} /> : <b className="c-go">Free</b>}<ChevronRight size={18} className="muted" /></span></button>
              {off ? <div className="row between" style={{ minHeight: 30 }}><span className="muted">Discount</span><Money v={-off} size={20} /></div> : null}
              {mode === 'adv' && <div className="row between" style={{ minHeight: 30 }}><span className="muted">Received now</span><Money v={-adv} size={20} /></div>}
              <div className="row between" style={{ marginTop: 8, paddingTop: 10, boxShadow: '0 -1px 0 var(--line)' }}><b className="b8">{mode === 'paid' ? 'Paid' : 'Rider collects'}</b><Money v={mode === 'adv' ? total - adv : total} size={34} /></div>
              <div className="row g8 mt8"><Btn size="sm" kind="soft" onClick={() => app.open(<OffSheet sub={sub} off={off} set={setOff} />)}>{off ? 'Change discount' : 'Give a discount'}</Btn><Btn size="sm" kind="soft" onClick={() => app.open(<NoteSheet note={note} tags={tags} done={(n, t) => { setNote(n); setTags(t); }} />)}>{note || tags.length ? [note, ...tags].filter(Boolean).join(', ') : 'Add a note or tag'}</Btn></div>
            </div>
          </Card>
        </div>
      </div>
    </Screen>
  );
}
