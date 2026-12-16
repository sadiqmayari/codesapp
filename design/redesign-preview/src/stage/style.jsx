import { useState } from 'react';
import { Book, Check, Truck } from 'lucide-react';
import { App, Btn, Chip, City, Code, Collect, Columns, Courier, Logo, Mark, Meter, Money, Ranked, Route, Seg, Slip, Split, Stages, Stepper, Switch, Tag, Thumb, createStore, useTear } from '../kit/index.jsx';
import { F, PRODUCTS, initShop, prod } from '../data/shop.js';
import { DARK, LIGHT } from '../tokens.js';
import { registry } from '../screens/index.js';

/** The Style page is itself drawn with the kit, inside one running app. */
export function Style({ theme }) {
  const [store] = useState(() => createStore(initShop));
  return <App registry={{ style: { id: 'style', title: 'Style', frame: 'style', C: Page, props: { theme } }, 'not-found': registry['not-found'] }} store={store} start="style" role="owner" theme={theme} />;
}
const COLOURS = [['ink', 'Ink', 'Text, lines, what is done'], ['go', 'Go', 'The next step, and money received'], ['move', 'Moving', 'On its way'], ['wait', 'Waiting', 'Needs a look'], ['stop', 'Problem', 'Needs you now'], ['table', 'Table', 'Behind the paper'], ['paper', 'Paper', 'Every card and slip'], ['line', 'Hairline', 'Splits rows'], ['perf', 'Tear line', 'Dots, and stops not reached'], ['night', 'Night', 'Laptop menu, messages at the bottom']];
function Page({ theme }) {
  const T = theme === 'dark' ? DARK : LIGHT;
  const [st, tear] = useTear();
  const [seg, setSeg] = useState('a'); const [on, setOn] = useState(true); const [n, setN] = useState(2); const [at, setAt] = useState('book');
  const S = ({ t, p, children }) => <section className="sy-s"><div className="sy-t"><h2>{t}</h2>{p && <p>{p}</p>}</div><div className="sy-c">{children}</div></section>;
  return (
    <section className="scr"><div className="bd sy" data-scroll>
      <header className="sy-h"><Logo size={30} /><h1>An order is a parcel.<br />So it looks like one.</h1><p>Orders and parcels are drawn as courier slips: city code, what to collect, and a tear line. The part under the tear line always holds the one next step. Everything that is not an order stays plain paper, so the slip is what you see first.</p></header>
      <S t="The slip" p="Tap Book. The stub tears off and the parcel moves on. Undo brings it back.">
        <div style={{ maxWidth: 400 }}><Slip torn={st('x').torn} gone={st('x').gone} stub={<><Courier k="leopards" /><span className="t-sm muted grow"><b style={{ color: 'var(--ink)' }}>88%</b> delivered in Lahore</span><Btn size="sm" kind="go" icon={Truck} onClick={() => tear('x')}>Book</Btn></>}>
          <span className="row between"><Code size={20}>#61676</Code><span className="t-sm muted">2 h</span></span>
          <span className="row g12" style={{ marginTop: 7 }}><City c="LHE" /><span className="grow"><b className="b7" style={{ display: 'block', fontSize: 17 }}>Ayesha K.</b><span className="t-sm muted">DHA Phase 5, Lahore</span></span><Collect v={3850} /></span>
          <span className="t-sm" style={{ display: 'block', marginTop: 8 }}>1 × Block-print shawl, 1 × Stoneware mug</span><Route at={1} style={{ marginTop: 9 }} />
        </Slip></div>
      </S>
      <S t="The route line" p="Five stops, the same everywhere: on a slip, in a chat, on the order page, on the customer’s tracking page, and as the switch on top of Orders.">
        <div className="col g20" style={{ maxWidth: 560 }}><Route at={1} labels times={['10:36', '10:42']} /><Route at={3} tone="wait" labels times={['Mon', 'Mon', 'Mon', 'Tue']} /><Route at={3} tone="stop" back labels times={['Fri', 'Fri', 'Fri', 'Today']} /><Route at={4} labels times={['Sat', 'Sat', 'Sat', 'Sun', 'Today']} /></div>
        <div style={{ maxWidth: 560, marginTop: 14 }}><Stages value={at} onChange={setAt} items={[['confirm', 'Confirm', 23], ['book', 'Book', 41], ['dispatch', 'Dispatch', 38], ['way', 'On the way', 612], ['done', 'Delivered', 88]].map(([id, label, x]) => ({ id, label, n: x }))} /></div>
      </S>
      <S t="Colour" p="Green means one thing: go, or money that arrived. Colour never speaks alone, there is always a word next to it. Every text colour reaches at least 4.5 to 1 on its paper.">
        <div className="sy-k">{COLOURS.map(([k, l, d]) => <div key={k}><i style={{ background: T[k] }} /><b>{l}</b><span className="t-sm muted">{d}</span><code>{T[k]}</code></div>)}</div>
      </S>
      <S t="Letters" p="Sofia Sans for everything you read. Its narrow cut for what you look up: codes, order numbers, money. Like the big print on a label, it can be read from an arm’s length.">
        <div className="row wrap g24 base"><Code size={88}>LHE 61676</Code><Money v={312480} size={88} /></div>
        <p style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-.02em', margin: '14px 0 6px' }}>37 need help, couriers ask about 12</p><p style={{ fontSize: 16.5, maxWidth: 560 }}>Leopards asks: nobody picked up the phone. Try again or send it back?</p><p className="ur" style={{ textAlign: 'left', fontSize: 20 }}>کارڈ سے ادائیگی کر دی ہے</p>
      </S>
      <S t="Buttons and controls" p="At least 44 pixels high, 48 for the main one. The label says what happens, with the number in it.">
        <div className="row wrap g12"><Btn kind="go" icon={Truck}>Book all 40</Btn><Btn kind="ink">Open order</Btn><Btn>Print label</Btn><Btn kind="soft">Add a product</Btn><Btn kind="stop">Cancel order</Btn><Btn kind="go" busy>Booking</Btn><Btn disabled>Nothing changed yet</Btn></div>
        <div className="row wrap g16 mt16"><div style={{ width: 280 }}><Seg value={seg} onChange={setSeg} items={[{ id: 'a', label: 'Profit' }, { id: 'b', label: 'Cash' }]} /></div><Stepper v={n} set={setN} /><Switch on={on} set={setOn} label="Example" /><Chip on>Waiting 17</Chip><Chip>Mine</Chip><Tag tone="go">Paid</Tag><Tag tone="wait">2 came back</Tag><Tag tone="stop">Sold out</Tag><Tag ai>AI</Tag></div>
      </S>
      <S t="AI is dotted" p="Anything written or read by AI sits in a dotted box until a person has used it. No glow and no sparkles: you always know what came from where.">
        <div className="sug" style={{ margin: 0, maxWidth: 400, background: 'var(--paper)' }}><div className="row g8"><Tag ai>AI</Tag><span className="t-sm muted">Suggested answer</span></div><p>No problem. We have asked Leopards to deliver again tomorrow.</p><div className="row g8"><Btn size="sm">Change it</Btn><Btn size="sm" kind="ink" grow>Send this</Btn></div></div>
      </S>
      <S t="Charts" p="One sentence first, then the picture. Slide a finger over it to read any point. The value sits above the chart, never under your finger.">
        <div className="w2"><div className="card"><div className="card-b" style={{ paddingTop: 14 }}><Columns data={F.today.hours.map(([l, v, w]) => ({ l, v, w }))} hi={6} ticks={3} was="last Wed" /></div></div>
          <div className="card"><div className="card-b" style={{ paddingTop: 14 }}><Ranked rows={[['Tcs', 87], ['Leopards', 84], ['PostEx', 81], ['M&P', 80], ['Trax', 78]].map(([label, v]) => ({ label, v }))} fmt={(v) => `${v}%`} max={100} /></div></div></div>
      </S>
      <S t="Movement" p="Short, and only when something changes place: a stub tears off, a page slides in, a stamp lands when an order is made. Nothing moves for decoration, and it all stops for people who switch motion off.">
        <div className="row wrap g24"><span className="stamp" style={{ animation: 'none' }}>Order #61713</span></div>
      </S>
    </div></section>
  );
}
