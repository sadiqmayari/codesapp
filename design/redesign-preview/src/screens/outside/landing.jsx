/* The website. The first half is one order on its way from a message to the
   bank. The second half shows pieces of the app at work, then price and questions. */
import { useRef, useState } from 'react';
import { Check, Minus, Send } from 'lucide-react';
import { Avatar, Btn, Channel, Courier, Money, Tag, fmt, useApp, useShop, useTear } from '../../kit/index.jsx';
import { COURIERS, PEOPLE, person } from '../../data/shop.js';
import { SHORT } from '../../data/facts.js';
import { PLANS } from '../profit/data.js';
import { OrderSlip } from '../orders/board.jsx';
import { Faq, Legal, MAIL, Pub, Top, cx } from './frame.jsx';
import { STEPS, Stage } from './journey.jsx';

const QUESTIONS = [
  ['How long until I can use it?', 'Create your shop and confirm your email. We look at each new shop ourselves, usually within one working day, and write to you when it is open.'],
  ['Do I need a special WhatsApp number?', 'You need WhatsApp’s official business connection with a number of your own. The setup guide takes you through it step by step.'],
  ['Which couriers can I book?', `${Object.values(COURIERS).map((c) => c.name).join(', ')}. You use your own account and your own rates with each of them.`],
  ['Which shops does it connect to?', 'Shopify and WooCommerce. You can also connect more than one shop and see them together or one by one.'],
  ['What else will I pay?', 'Meta bills its own message charges straight to you. Answers written by the AI are added to your next CodesApp invoice, in the same currency.'],
  ['Can I change my plan later?', 'Yes. Ask for another plan from the billing page at any time.'],
  ['Is my customers’ data safe?', 'Each shop is kept apart from every other shop. The keys to your WhatsApp, shop and couriers are stored encrypted, and you can ask us to delete everything.'],
];

export function Landing() {
  const app = useApp();
  const box = useRef(null); const steps = useRef([]);
  const [step, setStep] = useState(0);
  const phone = !app.wide;
  /* The step whose text has reached the reading line is the one on the slip. */
  const read = () => {
    const b = box.current; if (!b) return;
    const line = b.getBoundingClientRect().top + b.clientHeight * (phone ? 0.82 : 0.66);
    let on = 0;
    steps.current.forEach((el, i) => { if (el && el.getBoundingClientRect().top < line) on = i; });
    setStep(on);
  };
  const go = (i) => {
    const b = box.current; const el = steps.current[i]; if (!el) return;
    const top = el.getBoundingClientRect().top - b.getBoundingClientRect().top + b.scrollTop;
    b.scrollTo({ top: i === 0 ? 0 : top - b.clientHeight * (phone ? 0.63 : 0.4), behavior: 'smooth' });
  };
  const start = <Btn kind="go" full={phone} to="register">Start free setup</Btn>;
  return (
    <Pub ref={box} onScroll={read} foot={phone && start} className="ou-land"
      top={<Top night>{!phone && <><Btn size="sm" kind="quiet" onClick={() => jump(box, 'ou-price')}>Price</Btn><Btn size="sm" kind="quiet" to="track">Track a parcel</Btn><Btn size="sm" kind="quiet" to="partner-apply">For agencies</Btn></>}<Btn size="sm" kind="night" to="login">Sign in</Btn></Top>}>
      <div className="ou-hero"><div className="ou-w">
        <div className="ou-intro">
          <h1>From a WhatsApp message to cash in the bank</h1>
          <p>CodesApp is the order desk for online shops in Pakistan. Follow one order.</p>
          {!phone && <div className="row g16" style={{ marginTop: 26 }}>{start}</div>}
        </div>
        <div className="ou-stick"><Stage step={step} go={go} /></div>
        <ol className="ou-steps">{STEPS.map(([t, s], i) => <li key={t} ref={(el) => { steps.current[i] = el; }} className={cx(i === step && 'on')}><span className="code">{i + 1}</span><div><h2>{t}</h2><p>{s}</p></div></li>)}</ol>
      </div></div>
      <Works />
      <Chats /><Orders /><Cash /><People /><Also /><Price /><Facts /><Agencies />
      <section className="ou-sec"><div className="ou-w ou-read"><h2>Questions people ask first</h2><Faq items={QUESTIONS} />
        <p className="ou-ask">Something else? Write to us at <b>{MAIL}</b>. A person answers.</p></div></section>
      <section className="ou-last"><div className="ou-w"><h2>Your next order could be a slip</h2><p>Four fields, one email to confirm, and we look at your shop within one working day.</p>{!phone && <Btn kind="night" to="register">Start free setup</Btn>}</div></section>
      <Legal here="landing" />
    </Pub>
  );
}
const jump = (box, id) => { const b = box.current; const el = b?.querySelector(`.${id}`); if (el) b.scrollTo({ top: el.offsetTop - 8, behavior: 'smooth' }); };

/* ------------------------------------------------------------ works with */
const Works = () => (
  <section className="ou-works"><div className="ou-w">
    <p>Works with what you already use</p>
    <div>{[['wa', 'WhatsApp'], ['ig', 'Instagram'], ['fb', 'Messenger']].map(([k, t]) => <span key={k}><Channel k={k} size={26} />{t}</span>)}<span>Shopify</span><span>WooCommerce</span></div>
    <div>{Object.keys(COURIERS).map((k) => <Courier k={k} key={k} big />)}</div>
  </div></section>
);

/** Text on one side, a working piece of the app on the other. */
const Part = ({ title, text, children, flip }) => (
  <section className="ou-sec"><div className={cx('ou-w ou-part', flip && 'flip')}><div className="ou-say"><h2>{title}</h2><p>{text}</p></div><div className="ou-live">{children}</div></div></section>
);

/* ----------------------------------------------------------------- chats */
function Chats() {
  const [sent, send] = useState(false);
  return (
    <Part title="One list for every message" text="WhatsApp, Messenger and Instagram together, with the customer’s orders beside the chat. The assistant answers from your own products and rules, and hands over to a person when it should. You decide if it only suggests or also sends.">
      <div className="ou-talk">
        <div className="row g12"><Avatar name="Imran S." ch="wa" /><span className="grow"><b>Imran S.</b><span className="t-sm muted" style={{ display: 'block' }}>#61598, out for delivery</span></span><Tag>Sample chat</Tag></div>
        <p className="ou-cb">Parcel kab aaye ga?</p>
        {sent ? <p className="ou-cb me">Your parcel is out for delivery in Karachi today with TCS.</p>
          : <div className="ou-sug"><span className="t-sm muted">Suggested answer, from the order</span><p>Your parcel is out for delivery in Karachi today with TCS.</p><Btn kind="ink" size="sm" icon={Send} onClick={() => send(true)}>Send this answer</Btn></div>}
        {sent && <button type="button" className="lk" style={{ alignSelf: 'flex-end' }} onClick={() => send(false)}>Show it again</button>}
      </div>
    </Part>
  );
}

/* ---------------------------------------------------------------- orders */
function Orders() {
  const app = useApp(); const s = useShop();
  const [st, tear] = useTear();
  const [done, set] = useState([]);
  const list = s.orders.filter((o) => ['61670', '61681'].includes(o.id) && !done.includes(o.id));
  const act = (_, o) => tear(o.id, () => { set((d) => [...d, o.id]); app.toast(`#${o.id} booked with ${COURIERS[o.courier].name}`, { undo: () => set((d) => d.filter((x) => x !== o.id)) }); });
  /* On the website a slip does not open the app: only its own buttons work. */
  const hold = (e) => { if (e.target.closest('.slip-b')) { e.stopPropagation(); e.preventDefault(); app.toast('In the app, this opens the whole order'); } };
  return (
    <Part flip title="Orders are paper slips" text="Each slip shows the city, the cash to collect and the one next step. Tap Book and it tears off: label ready, tracking sent, shop updated. Parcels in trouble stand apart from the rest. Try it here.">
      <div className="stack" onClickCapture={hold}>
        {list.map((o) => <OrderSlip key={o.id} o={o} st={st(o.id)} onAct={act} />)}
        {!list.length && <div className="ou-empty"><Check size={26} strokeWidth={3} className="c-go" /><b>All booked</b><button type="button" className="lk" onClick={() => set([])}>Bring the slips back</button></div>}
      </div>
    </Part>
  );
}

/* ----------------------------------------------------------------- money */
function Cash() {
  const app = useApp();
  const short = SHORT.find((x) => x.id === '60931');
  const rows = [['60918', 'Lahore', 3700], ['60926', 'Faisalabad', 5140], [short.id, 'Rawalpindi', short.due, short.paid], ['60940', 'Multan', 2700]];
  return (
    <Part title="Know who owes you, down to one parcel" text="Couriers collect your cash and pay it later. Add their statement and CodesApp reads it line by line: paid in full, paid short, not paid yet. Then you know exactly what to ask for.">
      <div className="ou-paper">
        <div className="row between"><span><b>Leopards statement</b><span className="t-sm muted" style={{ display: 'block' }}>Sample, 4 of its lines</span></span><Courier k="leopards" big /></div>
        <ol>{rows.map(([id, city, due, paid = due]) => (
          <li key={id} className={cx(paid < due && 'bad')}><span className="code">#{id}</span><span className="grow muted">{city}</span>
            {paid < due ? <span className="r"><Money v={paid} size={22} /><span className="t-sm c-stop b7" style={{ display: 'block' }}>Rs {fmt(due - paid)} missing</span></span> : <><Money v={due} size={22} /><Check size={18} strokeWidth={3} className="c-go" aria-label="matches" /></>}</li>
        ))}</ol>
        <Btn full onClick={() => app.toast(`Claim written: #${short.id}, Rs ${fmt(short.due - short.paid)} missing`)}>Ask Leopards for Rs {fmt(short.due - short.paid)}</Btn>
      </div>
    </Part>
  );
}

/* ---------------------------------------------------------------- people */
function People() {
  const who = ['sana', 'bilal', 'usman', 'nida'].map(person);
  const did = { sana: '214 orders this month', bilal: 'confirms and books', usman: '42 parcels packed today', nida: '181 orders this month' };
  const here = PEOPLE.filter((p) => p.st === 'in' || p.st === 'late').length;
  return (
    <Part flip title="Your team in one place" text="Each person sees only what their job needs. Sales, packing and attendance are counted from real work, so commission and pay at the end of the month start from the same numbers.">
      <div className="ou-team"><b className="t-lg">{here} people at work</b>
        {who.map((p) => <div key={p.id} className="row g12"><Avatar name={p.name} /><span className="grow"><b>{p.name}</b><span className="t-sm muted" style={{ display: 'block' }}>{p.role}, {did[p.id]}</span></span><span className="r"><b className="code" style={{ fontSize: 20 }}>{p.t}</b><span className={cx('t-sm', p.st === 'late' ? 'c-wait b7' : 'muted')} style={{ display: 'block' }}>{p.st === 'late' ? 'late' : 'in'}</span></span></div>)}
      </div>
    </Part>
  );
}

/* ------------------------------------------------------------------ also */
const MORE = [
  ['Stock', 'One count for all your shops. Suppliers, stock takes and a check at packing.'],
  ['Returns', 'Scan what came back. The stock goes up and the order is closed.'],
  ['Tickets', 'Wrong, broken or missing item: solve it and send the replacement from the same page.'],
  ['Ads', 'What you spend on Meta, Google and TikTok against parcels that were really delivered.'],
  ['Broadcasts', 'Message a group of customers with an approved WhatsApp template.'],
  ['Profit', 'Sales, returns, couriers, ads and pay, month by month.'],
];
const Also = () => (
  <section className="ou-sec ou-also"><div className="ou-w"><h2>Also inside</h2><dl>{MORE.map(([t, s]) => <div key={t}><dt>{t}</dt><dd>{s}</dd></div>)}</dl></div></section>
);

/* ----------------------------------------------------------------- price */
const LINES = [['Contacts', (p) => p.has[0].split(' ')[0]], ['People in your team', (p) => p.has[1].split(' ')[0]], ['WhatsApp templates', (p) => p.has[2].split(' ')[0]], ['Chats, orders, couriers', () => true], ['Ads, payroll, stock', (p) => p.id !== 'start'], ['Growth Lab', (p) => p.id === 'scale']];
function Price() {
  const app = useApp();
  const [on, set] = useState('growth');
  const cur = PLANS.find((p) => p.id === on);
  const mark = (v) => (v === true ? <Check size={20} strokeWidth={3} aria-label="yes" /> : v === false ? <Minus size={20} className="muted" aria-label="no" /> : <b className="code">{v}</b>);
  return (
    <section className="ou-sec ou-price"><div className="ou-w">
      <div className="ou-say"><h2>One price a month</h2><p>Every plan has the whole order desk. Bigger plans hold more people and add ads, payroll and stock.</p></div>
      <div className="ou-plans" role="radiogroup" aria-label="Plan">
        <div className="hd0"><Tag>Sample prices</Tag></div>
        {PLANS.map((p) => <button type="button" key={p.id} role="radio" aria-checked={on === p.id} onClick={() => set(p.id)}><b>{p.name}</b><Money v={p.price} size={app.wide ? 44 : 31} /><span>a month</span></button>)}
        {LINES.map(([t, f]) => <div key={t} className="ln"><span>{t}</span>{PLANS.map((p) => <span key={p.id} className={cx(on === p.id && 'on')}>{mark(f(p))}</span>)}</div>)}
      </div>
      <div className="ou-pay"><Btn kind="ink" full={!app.wide} to="register" p={{ plan: on }}>Start with {cur.name}</Btn><p>Billed every 30 days from the day your shop is opened. Meta’s message charges are separate.</p></div>
    </div></section>
  );
}

/* ----------------------------------------------------------------- facts */
const FACTS = [
  ['The official connection', 'We use Meta’s own business API. No scanned codes, no phone that has to stay on.'],
  ['The 24 hour rule, handled', 'WhatsApp lets you write freely for 24 hours after a customer’s message. The app shows the time left, and offers approved templates after it.'],
  ['Your shop, kept apart', 'Each shop’s data is separate, and the keys to your accounts are encrypted.'],
  ['Made in Pakistan', 'Cash on delivery, city names and local couriers are the starting point here, not an extra.'],
];
const Facts = () => <section className="ou-sec ou-facts"><div className="ou-w">{FACTS.map(([t, s]) => <div key={t}><h3>{t}</h3><p>{s}</p></div>)}</div></section>;

const Agencies = () => (
  <section className="ou-sec ou-agency"><div className="ou-w"><div className="ou-say"><h2>You look after shops for others?</h2><p>Agencies bring their clients with one link, see who needs help, and earn on each invoice a client pays. Your clients pay CodesApp directly and can switch your access off at any time.</p></div>
    <div className="row g12 wrap"><Btn to="partner-apply">Apply as an agency</Btn><Btn kind="quiet" to="partner-login">Agency sign in</Btn></div></div></section>
);
