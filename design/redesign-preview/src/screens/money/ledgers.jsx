/* Two ledgers with one habit: when a line is in your accounting program, tick it. */
import { useState } from 'react';
import { Download, FileStack, Layers, MoreVertical, Plus, Upload } from 'lucide-react';
import { ActionSheet, Btn, Card, Chips, Courier, Empty, IconBtn, Money, Note, Options, Pick, Row, Screen, Sheet, fmt, useApp } from '../../kit/index.jsx';
import { COURIERS } from '../../data/shop.js';
import { CASH } from '../../data/facts.js';
import { PAYS } from './data.js';
import { payoutsNow, statementsNow, useMoney } from './state.js';
import { BookTick } from './parts.jsx';

/* ------------------------------------------------------------ statements */
/** Puts the single statements of one courier and month together. */
function MonthSheet({ list, onMake }) {
  const app = useApp();
  const sets = Object.keys(PAYS).map((k) => ({ k, rows: list.filter((x) => x.courier === k && x.month === 'November' && !x.many && x.st !== 'new') })).filter((x) => x.rows.length > 1);
  const [k, setK] = useState(sets[0]?.k);
  const cur = sets.find((x) => x.k === k);
  return (
    <Sheet title="One statement for a month" sub="November is over, December is still running" foot={sets.length ? <Btn kind="go" full onClick={() => { app.close(); onMake(cur); }}>Make one from {cur.rows.length} statements</Btn> : <Btn full onClick={app.close}>Close</Btn>}>
      {sets.length ? <Options value={k} onChange={setK} options={sets.map((x) => ({ id: x.k, label: COURIERS[x.k].name, sub: `${x.rows.length} statements, ${fmt(x.rows.reduce((a, r) => a + r.n, 0))} parcels`, lead: <Courier k={x.k} />, trail: <Money v={x.rows.reduce((a, r) => a + r.net, 0)} size={21} /> }))} /> : <Empty icon={Layers} title="November is done">Every courier already has one statement for November.</Empty>}
      {sets.length > 0 && <p className="t-sm muted">You get one paper with all parcels and one sum. The single statements move inside it.</p>}
    </Sheet>
  );
}
export function Statements() {
  const app = useApp();
  const { s, m, put } = useMoney();
  const [f, setF] = useState('all'); const [k, setK] = useState('all');
  let all = statementsNow(s, m);
  /* merged months */
  Object.keys(m.merged).filter((x) => m.merged[x]).forEach((c) => {
    const rows = all.filter((x) => x.courier === c && x.month === 'November' && !x.many);
    const i = all.indexOf(rows[0]);
    all = all.filter((x) => !rows.includes(x));
    all.splice(i, 0, { id: `n-${c}-all`, courier: c, span: 'All of November', n: rows.reduce((a, x) => a + x.n, 0), net: rows.reduce((a, x) => a + x.net, 0), came: `${rows.length} in one`, many: rows.length, month: 'November', st: 'books' });
  });
  const cnt = (st) => all.filter((x) => x.st === st).length;
  const list = all.filter((x) => (f === 'all' || x.st === f) && (k === 'all' || x.courier === k));
  const months = [...new Set(list.map((x) => x.month))];
  const open = (x) => (x.id.endsWith('-all') ? app.toast(`${x.many} statements in one, saved as PDF`) : app.go('statement', { id: x.id }));
  const book = (x) => (v) => { put('books', x.id, v); app.toast(v ? `${COURIERS[x.courier].name}, ${x.span}: in the books` : 'Taken out of the books', { undo: () => put('books', x.id, !v) }); };
  const make = (c) => { put('merged', c.k, 1); app.toast(`One November statement for ${COURIERS[c.k].name}`, { undo: () => put('merged', c.k, 0) }); };
  const fresh = cnt('new'); const loose = cnt('applied');
  const ico = <IconBtn icon={Layers} label="One statement for a month" onClick={() => app.open(<MonthSheet list={all} onMake={make} />)} />;

  const table = (rows) => (
    <table className="tbl mny-led">
      <thead><tr><th>Courier</th><th>Days</th><th className="r">Parcels</th><th className="r">To your bank</th><th>Came</th><th className="c">In the books</th></tr></thead>
      <tbody>{rows.map((x) => <tr key={x.id} className="tap" onClick={() => open(x)}><td><Courier k={x.courier} /></td><td><b className="b6">{x.span}</b></td><td className="r num">{fmt(x.n)}</td><td className="r"><Money v={x.net} size={23} /></td><td className="muted">{x.st === 'new' ? `Comes ${x.came}` : x.came}</td><td className="c" onClick={(e) => e.stopPropagation()}>{x.st === 'new' ? <Btn size="sm" to="statement" p={{ id: x.id }}>Check it</Btn> : <BookTick on={x.st === 'books'} set={book(x)} label={`In the books: ${COURIERS[x.courier].name}, ${x.span}`} />}</td></tr>)}</tbody>
    </table>
  );
  const lines = (rows) => rows.map((x) => (
    <div key={x.id} className="mny-l">
      <button type="button" onClick={() => open(x)}><Courier k={x.courier} /><span className="grow"><b className="b7 nw" style={{ display: 'block' }}>{x.many ? 'Whole month' : x.span}</b><span className="t-sm muted">{x.many ? `${x.many} in one` : `${x.n} parcels`}</span></span><b className="code" style={{ fontSize: 22 }}>{fmt(x.net)}</b></button>
      <BookTick on={x.st === 'books'} set={book(x)} label={`In the books: ${COURIERS[x.courier].name}, ${x.span}`} />
    </div>
  ));
  return (
    <Screen title="Statements" sub={`Rs ${fmt(CASH.in[0].v)} came this month`} actions={ico} foot={<Btn kind="go" full icon={Upload} to="statement-upload">Add a statement</Btn>}>
      <Chips value={f} onChange={setF} items={[{ id: 'all', label: 'All' }, { id: 'new', label: 'To check', n: fresh }, { id: 'applied', label: 'Not in the books', n: loose }, { id: 'books', label: 'In the books', n: cnt('books') }]}
        tail={<Pick label="Courier" value={k} onChange={setK} options={[{ id: 'all', label: 'All couriers' }, ...Object.keys(PAYS).map((x) => ({ id: x, label: COURIERS[x].name, lead: <Courier k={x} /> }))]} />} />
      {!app.wide && list.some((x) => x.st === 'new') && (
        <Card title="Check these first" pad={false}>{list.filter((x) => x.st === 'new').map((x) => <Row key={x.id} lead={<Courier k={x.courier} />} title={x.span} sub={x.wrong ? <><b className="c-stop">{x.wrong} of {x.n}</b> do not match</> : `All ${x.n} match`} trail={<Money v={x.net} size={22} />} onClick={() => open(x)} chev />)}</Card>
      )}
      {months.map((mo) => { const rows = list.filter((x) => x.month === mo && (app.wide || x.st !== 'new')); if (!rows.length) return null; const got = rows.filter((x) => x.st !== 'new'); return (
        <Card key={mo} title={mo} sub={got.length ? `Rs ${fmt(got.reduce((a, x) => a + x.net, 0))} received` : 'Nothing received yet'} pad={false} link={!app.wide && rows.length ? <span className="mny-bh">In the books</span> : mo === 'November' ? <Btn size="sm" kind="quiet" icon={Layers} onClick={() => app.open(<MonthSheet list={all} onMake={make} />)}>One for the month</Btn> : null}>
          {app.wide ? table(rows) : lines(rows)}
        </Card>
      ); })}
      {!list.length && <Card><Empty icon={FileStack} title={f === 'new' ? 'Nothing to check' : f === 'applied' ? 'All in the books' : 'No statement here'} action={<Btn size="sm" onClick={() => { setF('all'); setK('all'); }}>Show all</Btn>}>{f === 'new' ? 'Add a statement when a courier pays you.' : 'Try another courier or another filter.'}</Empty></Card>}
      {!app.wide && months.includes('November') && <Btn full icon={Layers} onClick={() => app.open(<MonthSheet list={all} onMake={make} />)}>Make one statement for November</Btn>}
    </Screen>
  );
}

/* ---------------------------------------------------------- card payouts */
/** paid − fee − tax − refund = bank, written the way you would on paper. */
function Equation({ x }) {
  const line = (l, v, c) => <div className={`mny-eq-r ${c || ''}`}><span>{l}</span><Money v={v} size={c ? 30 : 21} tone={c ? 'go' : undefined} /></div>;
  return (
    <div className="mny-eq">
      {line(`${x.n} customers paid by card`, x.paid)}
      {line('Card fee', -x.fee)}{line('Tax on it', -x.tax)}
      {x.refund && <div className="mny-eq-r"><span>Refund, #{x.refund[0]} {x.refund[1]}<em>{x.refund[3]}</em></span><Money v={-x.refund[2]} size={21} tone="stop" /></div>}
      {line('In your bank', x.bank, 'sum')}
    </div>
  );
}
function PayoutSheet({ x, on, set }) {
  const app = useApp();
  const orders = x.orders || Array.from({ length: x.n }, (_, i) => { const base = Math.floor(x.paid / x.n / 10) * 10; const step = (i - (x.n - 1) / 2) * 420; return [String(61220 - i * 7 - (x.paid % 60)), ['Aleena S.', 'Bashir K.', 'Dua M.', 'Ehsan R.', 'Fiza A.', 'Hammad L.', 'Irfan Z.', 'Javeria N.', 'Khalid O.', 'Lina P.', 'Musa G.', 'Noreen D.'][i], i === x.n - 1 ? 0 : Math.round((base + step) / 10) * 10]; });
  if (!x.orders) orders[x.n - 1][2] = x.paid - orders.reduce((a, o) => a + o[2], 0);
  return (
    <Sheet title={`Card payout, ${x.at}`} sub={`${x.n} orders`} size="wide" foot={<><Btn grow icon={Download} onClick={() => { app.close(); app.toast('Payout saved as PDF'); }}>Save as PDF</Btn><Btn grow kind={on ? 'line' : 'go'} onClick={() => { app.close(); set(!on); }}>{on ? 'Take out of the books' : 'Put in the books'}</Btn></>}>
      <Equation x={x} />
      <div><div className="sec" style={{ padding: 0 }}><h2 className="h">The orders inside</h2></div>
        {orders.map(([id, who, v]) => <div key={id} className="row between mny-o"><span><b className="b6">{who}</b> <span className="muted t-sm">#{id}</span></span><Money v={v} size={20} /></div>)}
        {x.refund && <div className="row between mny-o"><span><b className="b6">{x.refund[1]}</b> <span className="muted t-sm">#{x.refund[0]}, refund</span></span><Money v={-x.refund[2]} size={20} tone="stop" /></div>}
      </div>
    </Sheet>
  );
}
export function CardPayouts() {
  const app = useApp();
  const { m, put } = useMoney();
  const all = payoutsNow(m); const fresh = all.filter((x) => x.st === 'new'); const old = all.filter((x) => x.st !== 'new');
  const total = all.reduce((a, x) => a + x.bank, 0); const cost = all.reduce((a, x) => a + x.fee + x.tax, 0); const paid = all.reduce((a, x) => a + x.paid, 0);
  const book = (x) => (v) => { put('books', x.id, v); app.toast(v ? `${x.at}: in the books` : 'Taken out of the books', { undo: () => put('books', x.id, !v) }); };
  const show = (x) => app.open(<PayoutSheet x={x} on={x.st === 'books'} set={book(x)} />);
  const bookAll = () => { fresh.forEach((x) => put('books', x.id, true)); app.toast(`${fresh.length > 1 ? `${fresh.length} payouts` : fresh[0].at} in the books`, { undo: () => fresh.forEach((x) => put('books', x.id, false)) }); };
  return (
    <Screen head="money" actions={<IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title="Card payouts" items={[{ label: 'Add a file from the card gateway', icon: Plus, sub: 'Payments and settlement summary', onClick: () => app.note('Choosing a file') }, { label: 'Save December for Excel', icon: Download, onClick: () => app.toast('card-payouts-december.csv saved') }]} />)} />}
      foot={fresh.length ? <Btn kind="go" full onClick={bookAll}>{fresh.length > 1 ? `Put ${fresh.length === 2 ? 'both' : `all ${fresh.length}`} in the books` : `Put Rs ${fmt(fresh[0].bank)} in the books`}</Btn> : null}>
      <section className="card mny-top">
        <div className="grow"><span className="b6 muted">From cards in December</span><div className="hero"><small>Rs</small>{fmt(total)}</div>
          <p className="t-md">Cards cost you <b>Rs {((cost / paid) * 100).toFixed(1)} of every Rs 100</b>, fee and tax together.</p></div>
        <div className="mny-nxt"><span><b>Omar F. paid today</b><em>#61681 comes with the payout on Fri 18 Dec</em></span><Money v={7800} size={22} /></div>
      </section>
      {fresh.length > 0 && <div className="w2">{fresh.map((x) => (
        <Card key={x.id} title={x.at} sub={`All ${x.n} orders match`} link={<button type="button" className="lk" onClick={() => show(x)}>See orders</button>}>
          <Equation x={x} />
          <Btn size="sm" full className="mt12" onClick={() => book(x)(true)}>Put in the books</Btn>
        </Card>
      ))}</div>}
      {old.length > 0 && <Card title="In the books" sub={`Rs ${fmt(old.reduce((a, x) => a + x.bank, 0))}`} pad={false}>
        {app.wide ? (
          <table className="tbl mny-led"><thead><tr><th>Payout</th><th className="r">Orders</th><th className="r">Paid by card</th><th className="r">Fee and tax</th><th className="r">Refunds</th><th className="r">In your bank</th><th className="c">In the books</th></tr></thead>
            <tbody>{old.map((x) => <tr key={x.id} className="tap" onClick={() => show(x)}><td><b className="b6">{x.at}</b></td><td className="r num">{x.n}</td><td className="r num">{fmt(x.paid)}</td><td className="r num">{fmt(x.fee + x.tax)}</td><td className="r num">{x.back ? fmt(x.back) : <span className="muted">0</span>}</td><td className="r"><Money v={x.bank} size={23} /></td><td className="c" onClick={(e) => e.stopPropagation()}><BookTick on set={book(x)} label={`In the books: ${x.at}`} /></td></tr>)}</tbody></table>
        ) : old.map((x) => (
          <div key={x.id} className="mny-l"><button type="button" onClick={() => show(x)}><span className="grow"><b className="b7" style={{ display: 'block' }}>{x.at}</b><span className="t-sm muted">{x.n} orders, {fmt(x.fee + x.tax)} taken off</span></span><Money v={x.bank} size={22} /></button><BookTick on set={book(x)} label={`In the books: ${x.at}`} /></div>
        ))}
      </Card>}
      {!fresh.length && <Note tone="go">Every payout is checked and in the books.</Note>}
    </Screen>
  );
}
