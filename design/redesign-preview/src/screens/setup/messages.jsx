/* Messages that go out by themselves: after an order, for a left cart, on the way. */
import { useState } from 'react';
import { ChevronDown, Phone } from 'lucide-react';
import { Btn, Card, Field, Link, Money, Note, Row, Sheet, Switch, Toggle, WaBubble, fmt, useApp } from '../../kit/index.jsx';
import { prod } from '../../data/shop.js';
import { fill } from '../marketing/data.js';
import { Bub, Copy, Dev, MsgSheet, Page, Say, Val, cx, msg, useDraft } from './bits.jsx';

const H = (l) => l.map((n) => ({ id: n, label: n < 1 ? `${n * 60} min` : `${n} h` }));
const night = 'Nothing goes out between 22:00 and 9:00. It waits for the morning.';

/* ------------------------------------------------- after an order */
/* 68 say yes to the first message, 13 to the second, 9 on the phone, 10 never */
const Hundred = ({ on }) => {
  const a = 68; const b = on.again ? 13 : 0; const c = on.call ? 9 : 0;
  return <><div className="su-dots" role="img" aria-label={`Of 100 orders ${a} say yes at once, ${b} after the reminder, ${c} on the phone`}>{Array.from({ length: 100 }, (_, i) => <i key={i} className={i < a ? 'a' : i < a + b ? 'b' : i < a + b + c ? 'c' : 'z'} />)}</div>
    <div className="su-key"><span><i className="a" />{a} at once</span>{b > 0 && <span><i className="b" />{b} after the reminder</span>}{c > 0 && <span><i className="c" />{c} on the phone</span>}<span><i className="z" />{100 - a - b - c} no</span></div></>;
};
export function Confirm() {
  const app = useApp(); const [on, setOn] = useState({ all: true, again: true, call: true, stop: true }); const [open, setOpen] = useState('first');
  const [m, setM] = useState('confirm'); const d = useDraft({ again: 4, call: 8, who: 'desk', undo: 30, yes: 'Confirmed', no: 'Cancelled', wait: 'Waiting' });
  const V = (k, t, options, dot) => <Val t={t} v={d.v[k]} isNew={d.v[k] !== d.saved[k]} set={(x) => d.set({ [k]: x })} options={options} dot={dot} />;
  const flip = (k, yes, no) => (v) => { setOn((o) => ({ ...o, [k]: v })); app.toast(v ? yes : no, { undo: () => setOn((o) => ({ ...o, [k]: !v })) }); };
  const again = { ...msg('confirm'), b: 'Hi {First name}, your order {Order} is packed and waits for your yes. Shall we send it?', k: ['Yes, send it', 'Cancel order'] };
  const bub = { first: <Bub m={msg(m)} />, again: <Bub m={again} at="16:40" /> };
  const Step = ({ id, at, t, s, k, more }) => { const live = !k || on[k]; const cur = open === id; return (
    <div className={cx('su-step', !live && 'off')} aria-current={app.wide && cur && bub[id] ? 'true' : undefined}><time>{at}</time><div className="card"><button type="button" className="hd1" aria-expanded={cur} onClick={() => setOpen(cur && !app.wide ? null : id)}><span className="grow"><b>{t}</b><span className="t-sm muted">{live ? s : 'Off'}</span></span>{k ? <Switch label={t} on={live} set={flip(k, `${t}: on`, `${t}: off`)} /> : more ? <ChevronDown size={20} className="muted" style={{ transform: cur ? 'rotate(180deg)' : 'none' }} /> : null}</button>
      {cur && live && more && <div className="more">{!app.wide && bub[id]}{more}</div>}</div></div>); };
  const yes = 68 + (on.again ? 13 : 0);
  return (
    <Page title="Order confirmation" sub="Between “ordered” and “booked”" foot={d.bar} aside={on.all ? <Card title={open === 'again' ? 'The reminder' : 'The first message'} pad={false}>{bub[open] || bub.first}</Card> : null}>
      <Say tone={on.all ? '' : 'wait'} t={on.all ? `New orders get a WhatsApp message at once. ${yes} of 100 confirm by themselves.` : 'Nobody asks your customers. Your team has to call every order.'} action={!on.all && <Btn kind="go" onClick={() => setOn((o) => ({ ...o, all: true }))}>Turn it on</Btn>}>{on.all && <Hundred on={on} />}</Say>
      {on.all && <>
        <div className="su-steps">
          <Step id="start" at="0:00" t="Somebody orders" s="Website or chat. Orders paid by card skip all of this" />
          <Step id="first" at="0:00" t="The first message" s="With buttons: confirm, change, cancel" more={<div style={{ marginLeft: -10 }}><Link onClick={() => app.open(<MsgSheet title="First message" ids={['confirm', 'changed']} value={m} onPick={setM} />)}>Use another message</Link></div>} />
          <Step id="again" k="again" at={`${d.v.again}:00`} t="A reminder" s={`If there is no answer after ${d.v.again} h`} more={<p className="su-sent">Goes out after {V('again', 'Reminder after', H([2, 4, 6, 12]), '.')}</p>} />
          <Step id="call" k="call" at={`${d.v.call}:00`} t="A person calls" s="It lands under “Confirm” with a phone button" more={<p className="su-sent">After {V('call', 'Call after', H([6, 8, 12, 24]))} for {V('who', 'Who calls?', [{ id: 'desk', label: 'the order desk', sub: 'Bilal and Mehwish' }, { id: 'sales', label: 'the sales agents' }, { id: 'ai', label: 'nobody, only a list' }], '.')}</p>} />
        </div>
        <Card title="When somebody says no" pad={false}>
          <p className="su-sent in">They can change their mind for {V('undo', 'Change their mind for', [10, 30, 60, 120].map((n) => ({ id: n, label: `${n} min` })), '.')}</p><p className="t-sm muted" style={{ padding: '0 16px 8px' }}>Then the order closes and the stock goes back on sale.</p>
          <Toggle title="Tell them it is cancelled" sub="With a button to send it after all" on={on.stop} set={flip('stop', 'They get a message', 'No message')} />
        </Card>
        <Note icon={Phone}>6 of 100 numbers are not on WhatsApp. Those orders go to the phone list at once, in red.</Note>
        <Dev sub="Tags in Shopify and WooCommerce"><p className="t-sm muted">We only ever change these three tags. Your other tags stay.</p><div className="stack mt8"><Field label="When they say yes" value={d.v.yes} onChange={(x) => d.set({ yes: x })} /><Field label="When they say no" value={d.v.no} onChange={(x) => d.set({ no: x })} /><Field label="While we wait" value={d.v.wait} onChange={(x) => d.set({ wait: x })} /></div></Dev>
        <div><Btn kind="stop" size="sm" onClick={() => { setOn((o) => ({ ...o, all: false })); app.toast('No order is asked any more', { undo: () => setOn((o) => ({ ...o, all: true })) }); }}>Stop asking customers</Btn></div>
      </>}
    </Page>
  );
}

/* ------------------------------------------------------- left carts */
const CART = [{ id: 'cart1', at: 0.5, sent: 398, back: 31, rs: 118400 }, { id: 'cart2', at: 8, sent: 352, back: 19, rs: 71300 }, { id: 'cart3', at: 24, sent: 326, back: 14, rs: 57100 }];
const GIFT = { none: { l: 'nothing', b: 'Your bag closes tonight. Your {Product} is still in it.' }, ship: { l: 'free delivery', b: 'We pay the delivery if you order your {Product} today.' }, rs: { l: 'Rs 200 off', b: 'Order your {Product} today and take Rs 200 off with code {Code}.' }, ten: { l: '10% off', b: 'Order your {Product} today with 10% off. Your code is {Code}.' } };
export function Abandoned() {
  const app = useApp(); const [sel, setSel] = useState(0); const [on, setOn] = useState([true, true, true]); const [gift, setGift] = useState('ship'); const [hand, setHand] = useState('cart2');
  const d = useDraft({ a: 0.5, b: 8, c: 24 }); const keys = ['a', 'b', 'c']; const at = (i) => d.v[keys[i]]; const label = (h) => (h < 1 ? `${h * 60} min` : `${h} h`);
  const live = CART.filter((_, i) => on[i]); const back = live.reduce((a, x) => a + x.back, 0); const rs = live.reduce((a, x) => a + x.rs, 0); const n = live.length;
  const opt = [[0.5, 1, 2], [4, 8, 12], [24, 36, 48]];
  const flip = (i) => (v) => { setOn((o) => o.map((x, k) => (k === i ? v : x))); app.toast(v ? `Message ${i + 1} is on` : `Message ${i + 1} is off`, { undo: () => setOn((o) => o.map((x, k) => (k === i ? !v : x))) }); };
  const Body = ({ i }) => { const x = CART[i]; return (
    <Card title={`Message ${i + 1}`} pad={false} link={<span className="p8"><Switch label={`Message ${i + 1}`} on={on[i]} set={flip(i)} /></span>}>
      <div style={{ opacity: on[i] ? 1 : 0.999 }}><Bub m={msg(x.id)} b={i === 2 ? GIFT[gift].b : undefined} x={{ Product: 'stoneware mug', Code: 'WAPAS' }} pic={i ? null : prod('mug')} /></div>
      <p className="su-sent in" style={{ paddingTop: 12 }}>Goes out <Val t="How long after they left?" v={at(i)} isNew={at(i) !== d.saved[keys[i]]} set={(v) => d.set({ [keys[i]]: v })} options={H(opt[i])} /> after they left.</p>
      {i === 2 && <p className="su-sent in">You give <Val t="What do you give?" v={gift} set={(g) => { const o = gift; setGift(g); app.toast(g === 'none' ? 'No gift any more' : 'The gift is changed', { undo: () => setGift(o) }); }} options={Object.entries(GIFT).map(([id, g]) => ({ id, label: g.l }))} dot="." /></p>}
      <Row still title={on[i] ? `${x.back} came back` : 'Off'} sub={on[i] ? `Of ${fmt(x.sent)} sent` : `It brought ${x.back} orders in 30 days`} trail={<Money v={x.rs} size={21} tone={on[i] ? 'go' : undefined} />} />
    </Card>); };
  return (
    <Page title="Left carts" sub="Put in the bag, never ordered" className="su-broad" foot={d.bar}>
      <Say tone={n ? '' : 'wait'} t={n ? `${back} carts came back in the last 30 days, Rs ${fmt(rs)}.` : 'Left carts stay left.'} s={n ? `From 412 people who left their phone number. ${['', 'One message goes', 'Two messages go', 'Three messages go'][n]} out, and they stop the moment somebody orders or answers.` : 'Turn on at least the first message. It brings back the most.'} />
      <div className="su-time" role={app.wide ? undefined : 'tablist'}>{CART.map((x, i) => app.wide ? <div key={x.id} className={on[i] ? '' : 'off'}><b className="code">{label(at(i))}</b><span>{on[i] ? `${x.back} came back` : 'Off'}</span></div> : <button type="button" key={x.id} role="tab" aria-selected={sel === i} className={on[i] ? '' : 'off'} onClick={() => setSel(i)}><b className="code">{label(at(i))}</b><span>{on[i] ? `${x.back} came back` : 'Off'}</span></button>)}</div>
      {app.wide ? <div className="su-three">{CART.map((x, i) => <Body key={x.id} i={i} />)}</div> : <Body i={sel} key={sel} />}
      <Note>{night}</Note>
      <Card pad={false}><Row title="When your team writes by hand" sub={`“${msg(hand).t}”`} onClick={() => app.open(<MsgSheet title="Message your team sends" sub="From the list of left carts" ids={['cart1', 'cart2', 'cart3']} value={hand} onPick={setHand} />)} /><Row title="14 carts wait right now" to="abandoned" /></Card>
      <Dev sub="How your shops tell us about carts"><Copy label="Cart started (Shopify)" v="checkouts/create" hint="Working, last one 12:22" /><Copy label="Cart changed (Shopify)" v="checkouts/update" hint="Working, last one 12:36" /></Dev>
    </Page>
  );
}

/* ---------------------------------------------------- on the way */
const MOM = [
  { id: 'packed', t: 'Packed', s: 'The label is printed', m: { b: '{First name}, your order {Order} is packed. The courier picks it up today.', k: [] }, read: 0 },
  { id: 'sent', t: 'On its way', s: 'The courier has it', m: msg('sent'), n: 1598 },
  { id: 'city', t: 'Arrived in the city', s: 'One day before the door', m: { b: 'Your parcel is in {City}, {First name}. It comes tomorrow.', k: ['Track my parcel'] } },
  { id: 'ofd', t: 'Comes today', s: 'The rider has it', m: msg('ofd'), n: 1262 },
  { id: 'tried', t: 'Nobody was home', s: 'They pick a new day', m: msg('tried'), n: 218, bad: 1 },
  { id: 'back', t: 'Coming back', s: 'They can still take it', m: msg('back'), n: 131, bad: 1 },
  { id: 'done', t: 'Arrived', s: 'Is everything fine?', m: msg('delivered'), n: 1104 },
];
const X = { City: 'Lahore' };
function MomSheet({ x, b, set }) {
  const app = useApp(); const [t, setT] = useState(b);
  return <Sheet title={x.t} sub="Meta checks a new text, mostly within an hour" foot={<Btn kind="ink" full disabled={t === b || t.length < 10} onClick={() => { set(t); app.close(); app.toast('Sent to Meta. The old text stays until they say yes', { undo: () => set(b) }); }}>{t === b ? 'Nothing changed yet' : 'Send to Meta for a check'}</Btn>}><WaBubble body={fill(t, X)} buttons={x.m.k} /><Field label="Text" area={4} value={t} onChange={setT} /></Sheet>;
}
export function Delivery() {
  const app = useApp(); const [on, setOn] = useState({ packed: false, sent: true, city: false, ofd: true, tried: true, back: true, done: true }); const [all, setAll] = useState(true);
  const [sel, setSel] = useState(app.wide ? 'ofd' : null); const [txt, setTxt] = useState({});
  const n = MOM.filter((x) => on[x.id]).length; const cur = MOM.find((x) => x.id === sel); const b = (x) => txt[x.id] || x.m.b;
  const show = (x) => <><WaBubble body={fill(b(x), X)} buttons={x.m.k.map((k) => (/^Track/.test(k) ? { label: k, url: true } : k))} /><div className="row between" style={{ marginTop: 4 }}><span className="t-sm muted">{x.n ? `${fmt(x.n)} sent in December` : 'Never sent yet'}</span><Link onClick={() => app.open(<MomSheet x={x} b={b(x)} set={(t) => setTxt((o) => ({ ...o, [x.id]: t }))} />)}>Change text</Link></div></>;
  return (
    <Page title="Delivery messages" sub="From your door to theirs" aside={all && cur ? <Card title={`“${cur.t}”`}>{show(cur)}</Card> : null}>
      <Say tone={all ? '' : 'wait'} t={all ? `Customers hear from you at ${n} of 7 moments.` : 'Customers hear nothing on the way.'} s={all ? '78 of 100 read them. “Comes today” saves the most returns, because people keep the cash ready.' : 'Expect more “where is my parcel” chats.'} />
      <Card pad={false}><Toggle title="Send delivery messages" sub="By itself, for every courier" on={all} set={(v) => { setAll(v); app.toast(v ? 'Messages go out again' : 'All seven are off', { undo: () => setAll(!v) }); }} /></Card>
      {all && <section className="card su-road">{MOM.map((x, i) => (
        <div key={x.id} className={cx('su-stop', !on[x.id] && 'off', x.bad && 'bad', i === MOM.length - 1 && 'end')} aria-current={app.wide && sel === x.id ? 'true' : undefined}><i />
          <div><button type="button" aria-expanded={sel === x.id} onClick={() => setSel(sel === x.id && !app.wide ? null : x.id)}><b>{x.t}</b><span className="t-sm muted">{x.s}</span></button><Switch label={x.t} on={on[x.id]} set={(v) => { setOn((o) => ({ ...o, [x.id]: v })); app.toast(v ? `“${x.t}” goes out` : `“${x.t}” is off`, { undo: () => setOn((o) => ({ ...o, [x.id]: !v })) }); }} /></div>
          {!app.wide && sel === x.id && <div className="su-open">{show(x)}</div>}
        </div>))}</section>}
      <Note>{night}</Note>
      <Card pad={false}><Row title="The tracking page" sub="Opens from “Track my parcel”" to="set-tracking" /></Card>
    </Page>
  );
}
