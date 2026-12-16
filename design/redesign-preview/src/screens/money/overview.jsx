/* First page of Money: one stream from the courier's van to what is left. */
import { CheckCheck, ChevronRight, FileText, ReceiptText, TriangleAlert, TrendingUp, Upload } from 'lucide-react';
import { Btn, Card, Money, Row, Screen, Sheet, Tools, Walk, fmt, short, useApp } from '../../kit/index.jsx';
import { F } from '../../data/shop.js';
import { CASH } from '../../data/facts.js';
import { Todo } from '../today/today.jsx';
import { CASES, ONWAY, owedNow } from './data.js';
import { payoutsNow, shortNow, statementsNow, useMoney } from './state.js';

const add = (list) => list.reduce((a, x) => a + x.v, 0);
export const IN = add(CASH.in); export const OUT = add(CASH.out); const LEFT = IN - OUT;

/* ---------------------------------------------------------------- stream */
/* Five stops, 100 units each. Thickness is money. The same drawing runs down on
   a phone and across on a laptop: only the two axes change places. */
const COL = ['color-mix(in srgb,var(--move) 42%,var(--paper))', 'var(--move)', 'var(--go)', 'var(--c-quiet)', 'var(--go)'];
function Stream({ v, across }) {
  const top = Math.max(...v); const w = v.map((x) => (x / top) * 72); const c = 44;
  const P = (a, x) => (across ? `${a.toFixed(1)} ${x.toFixed(1)}` : `${x.toFixed(1)} ${a.toFixed(1)}`);
  const band = (i) => {
    const h = w[i] / 2; const h0 = i ? (w[i - 1] / 2 + h) / 2 : h; const h1 = i < 2 ? (w[i + 1] / 2 + h) / 2 : h; const y0 = i * 100 + 1; const y1 = (i + 1) * 100 - 1;
    const edge = (s) => [[y0, c + s * h0], [y0 + 14, c + s * h0], [y0 + 14, c + s * h], [y0 + 30, c + s * h], [y1 - 30, c + s * h], [y1 - 14, c + s * h], [y1 - 14, c + s * h1], [y1, c + s * h1]];
    const L = edge(-1); const R = edge(1).reverse();
    const run = (e) => `${P(...e[0])} C${P(...e[1])} ${P(...e[2])} ${P(...e[3])} L${P(...e[4])} C${P(...e[5])} ${P(...e[6])} ${P(...e[7])}`;
    return `M${run(L)} L${run(R)} Z`;
  };
  const x0 = c - w[2] / 2; const split = x0 + w[4]; const x1 = c + w[2] / 2; const y = 301; const t = (x1 - split - 2) / 2; const mid = 300 + (across ? 34 : 46);
  const out = `M${P(y, split + 2)} C${P(mid + t, split + 2)} ${P(mid + t, split + 14)} ${P(mid + t, 100)} L${P(mid - t, 100)} C${P(mid - t, x1 + 4)} ${P(mid - t, x1)} ${P(y, x1)} Z`;
  return (
    <svg className="mny-st-s" viewBox={across ? '0 0 500 100' : '0 0 100 500'} preserveAspectRatio="none" aria-hidden="true">
      {[0, 1, 2].map((i) => <path key={i} d={band(i)} fill={COL[i]} />)}
      <path d={out} fill={COL[3]} />
      <path d={`M${P(y, x0)} L${P(y, split)} L${P(478, split)} L${P(478, x0)} Z`} fill={COL[4]} />
    </svg>
  );
}
function OutSheet() {
  return (
    <Sheet title="Paid out" sub="1 to 16 December">
      <Walk rows={[{ label: 'Came in', total: IN }, ...CASH.out.map((x) => ({ label: x.label, v: -x.v })), { label: 'Left over', total: LEFT, c: 'var(--go)' }]} fmt={(v) => `Rs ${fmt(v)}`} />
      <Btn full to="pnl-cash">Open the cash view</Btn>
    </Sheet>
  );
}

/* ---------------------------------------------------------------- screen */
export function MoneyHome() {
  const app = useApp();
  const { s, m } = useMoney();
  const owed = owedNow(s, m); const sh = shortNow(s, m); const st = statementsNow(s, m);
  const toCheck = st.filter((x) => x.st === 'new'); const tcs = toCheck.find((x) => x.id === 'tcs');
  const cards = payoutsNow(m).filter((x) => x.st === 'new'); const cases = CASES.filter((x) => !m.cases[x.id]);
  const coming = st.filter((x) => x.st === 'applied' && /Dec$/.test(x.came) && x.came.startsWith('Thu')).reduce((a, x) => a + x.net, 0);
  const fin = app.role === 'finance';
  const stops = [
    { t: 'On the way', v: ONWAY[1], s: `${ONWAY[0]} parcels, not delivered yet`, to: fin ? 'courier-cash' : 'orders-way' },
    { t: 'With couriers', v: owed.total, s: coming ? `Rs ${short(coming)} more comes tomorrow` : `Delivered, oldest ${owed.rows[0].oldest} days`, to: 'courier-cash', big: 1 },
    { t: 'In your bank', v: IN, s: '1 to 16 December', to: 'statements', sign: 1 },
    { t: 'Paid out', v: -OUT, s: 'Suppliers, ads, rent', on: () => app.open(<OutSheet />) },
    { t: 'Left over', v: LEFT, s: 'More than on 1 December', to: 'pnl-cash', tone: 'go' },
  ];
  const due = CASH.due.reduce((a, x) => a + x.v, 0);
  return (
    <Screen head="money" foot={tcs ? <Btn kind="go" full icon={CheckCheck} to="statement" p={{ id: 'tcs' }}>Check TCS: 2 of 268 do not match</Btn> : <Btn kind="go" full icon={Upload} to="statement-upload">Add a statement</Btn>}>
      <Tools items={[{ to: 'statements', label: 'Statements', icon: ReceiptText }, { to: 'dispatch-lists', label: 'Load sheets', icon: FileText }, { to: 'short-paid', label: 'Paid short', icon: TriangleAlert }]} />
      <section className="card mny-home">
        <h2 className="mny-say">Couriers hold most of your money: <span className="nw">Rs {short(owed.total)}</span></h2>
        <div className={app.wide ? 'mny-st across' : 'mny-st'}>
          <Stream v={[ONWAY[1], owed.total, IN, OUT, LEFT]} across={app.wide} />
          <div className="mny-st-l">
            {stops.map((x) => <button type="button" key={x.t} onClick={x.on || (() => app.go(x.to, {}, { push: true }))}><span className="grow"><b>{x.t}</b><Money v={x.v} sign={!!x.sign} size={x.big ? 36 : 27} tone={x.tone} /><em>{x.s}</em></span><ChevronRight size={20} className="chev" /></button>)}
          </div>
        </div>
      </section>
      <div className="w21">
        <Todo title="Waits for you" items={[
          { n: toCheck.length, t: toCheck.length === 1 ? 'Statement to check' : 'Statements to check', s: toCheck.map((x) => (x.id === 'tcs' ? 'TCS, 2 do not match' : x.id === 'mnp' ? 'M&P, all match' : 'Leopards, all match')).join(' · '), to: toCheck.length === 1 ? 'statement' : 'statements', p: toCheck.length === 1 ? { id: toCheck[0].id } : {} },
          { n: sh.open.length, tone: 'stop', t: 'Parcels were paid short', s: `Rs ${fmt(sh.total)} is missing`, to: 'short-paid' },
          { n: cards.length, t: cards.length === 1 ? 'Card payout to check' : 'Card payouts to check', s: `Rs ${fmt(cards.reduce((a, x) => a + x.bank, 0))}, already in your bank`, to: 'card-payouts' },
          ...(fin ? [] : [{ n: cases.length, t: cases.length === 1 ? 'Order to review' : 'Orders to review', s: 'The courier and your records disagree', to: 'review-orders' }]),
          { n: CASH.due.length, tone: 'wait', t: 'Bills to pay this week', s: `Rs ${fmt(due)}, internet on Friday, rent on Sunday`, to: 'expenses' },
        ]} />
        {!fin && <Card title="Did it pay off?" pad={false}><Row lead={<span className="alr go"><TrendingUp size={21} /></span>} title={`${F.pnl.month.split(' ')[0]} left you Rs ${short(F.pnl.profit)}`} sub={`Profit after every cost, ${F.pnl.margin} of every Rs 100 you sold`} wrap to="pnl" chev /></Card>}
      </div>
    </Screen>
  );
}
