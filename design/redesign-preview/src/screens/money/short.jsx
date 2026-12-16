/* Money that is missing, and orders whose records tell two stories. */
import { useState } from 'react';
import { BadgeCheck, CheckCheck, Copy, Download, MessageCircle, RotateCcw, ScanLine, SearchX, Undo2, UserCheck } from 'lucide-react';
import { ActionSheet, Btn, Card, Chips, City, Courier, Empty, IconBtn, Money, Options, Screen, Sheet, Slip, Tag, fmt, useApp, useTear } from '../../kit/index.jsx';
import { CITY, COURIERS } from '../../data/shop.js';
import { CASES, KINDS } from './data.js';
import { shortNow, useMoney } from './state.js';
import { MessageSheet, Versus, askText } from './parts.jsx';

/* ------------------------------------------------------------ paid short */
const END = { paid: 'They paid', gone: 'Let go' };
const WHY = ['Too small to chase', 'Customer really paid less', 'Parcel was damaged', 'Another reason'];
function SettleSheet({ x, onAsk, onSet }) {
  const app = useApp(); const c = COURIERS[x.courier].name;
  const [v, set] = useState(x.st === 'asked' ? 'paid' : 'asked'); const [why, setWhy] = useState(WHY[0]);
  const go = () => { app.close(); if (v === 'asked') onAsk(x); else onSet(x, v, v === 'gone' ? why : undefined); };
  return (
    <Sheet title={`Rs ${fmt(x.miss)} is missing`} sub={`#${x.id} · ${x.who}, ${CITY[x.city]}`} lead={<Courier k={x.courier} big />}
      foot={<Btn kind={v === 'gone' ? 'ink' : 'go'} full onClick={go}>{v === 'asked' ? `Ask ${c} for Rs ${fmt(x.miss)}` : v === 'paid' ? `Yes, Rs ${fmt(x.miss)} arrived` : `Let Rs ${fmt(x.miss)} go`}</Btn>}>
      <Versus a={['Customer paid', `Delivered ${x.at}`, x.due]} b={[`${c} paid you`, x.paid ? 'Only a part' : 'Nothing at all', x.paid]} />
      <Options value={v} onChange={set} options={[
        { id: 'asked', label: x.st === 'asked' ? 'Ask again' : `Ask ${c}`, sub: 'Opens a message that is ready to send', lead: <MessageCircle size={22} /> },
        { id: 'paid', label: 'They paid it', sub: 'The order is closed', lead: <BadgeCheck size={22} /> },
        { id: 'gone', label: 'Let it go', sub: 'Counts as a loss, with your reason', lead: <Undo2 size={22} /> },
      ]} />
      {v === 'gone' && <div><span className="lbl">Why</span><div className="row wrap g8">{WHY.map((w) => <button type="button" key={w} className="chip" aria-pressed={why === w} onClick={() => setWhy(w)}>{w}</button>)}</div></div>}
    </Sheet>
  );
}
export function ShortPaid() {
  const app = useApp();
  const { s, m, put } = useMoney();
  const [old, setOld] = useState(false);
  const { list, open, total } = shortNow(s, m);
  const by = Object.keys(COURIERS).map((k) => ({ k, rows: open.filter((x) => x.courier === k) })).filter((x) => x.rows.length).map((x) => ({ ...x, sum: x.rows.reduce((a, r) => a + r.miss, 0) })).sort((a, b) => b.sum - a.sum);
  const closed = list.filter((x) => END[x.st]);
  const ask = (k, rows) => app.open(<MessageSheet title={`Ask ${COURIERS[k].name}`} sub={`Rs ${fmt(rows.reduce((a, x) => a + x.miss, 0))}, ${rows.length} ${rows.length === 1 ? 'parcel' : 'parcels'}`} text={askText(k, rows, 'short')} onCopy={() => { const was = rows.map((x) => [x.id, m.short[x.id]]); rows.forEach((x) => put('short', x.id, { st: 'asked' })); app.toast(`Copied. ${COURIERS[k].name} is marked as asked`, { undo: () => was.forEach(([i, v]) => put('short', i, v)) }); }} />);
  const setOne = (x, st, why) => { const was = m.short[x.id]; put('short', x.id, { st, why }); app.toast(st === 'paid' ? `#${x.id} closed, Rs ${fmt(x.miss)} arrived` : `#${x.id}: Rs ${fmt(x.miss)} let go`, { undo: () => put('short', x.id, was) }); };
  const next = by.find((x) => x.rows.some((r) => r.st === 'open')); const todo = next?.rows.filter((r) => r.st === 'open');
  const asked = open.filter((x) => x.st === 'asked').length;
  return (
    <Screen title="Paid short" sub="Couriers gave you less than they collected" actions={<IconBtn icon={Download} label="Save the list for Excel" onClick={() => app.toast('paid-short.csv saved')} />}
      foot={next ? <Btn kind="go" full icon={Copy} onClick={() => ask(next.k, todo)}>Ask {COURIERS[next.k].name} for Rs {fmt(todo.reduce((a, x) => a + x.miss, 0))}</Btn> : null}>
      {open.length > 0 ? (
        <section className="card mny-top">
          <div className="grow"><span className="b6 muted">Missing</span><div className="hero c-stop"><small>Rs</small>{fmt(total)}</div>
            <p className="t-md">on {open.length} {open.length === 1 ? 'parcel' : 'parcels'}. {asked === 0 ? 'You have not asked for it yet.' : asked === open.length ? 'Every courier has been asked.' : `Asked for ${asked}, ${open.length - asked} to go.`}</p></div>
          <div className="mny-share" role="img" aria-label={by.map((x) => `${COURIERS[x.k].name} Rs ${fmt(x.sum)}`).join(', ')}>{by.map((x) => <span key={x.k} style={{ flexGrow: x.sum }}><i /><b className="cut">{COURIERS[x.k].name}</b></span>)}</div>
        </section>
      ) : <Card><Empty icon={CheckCheck} title="Nothing is missing" action={<Btn to="statements">Statements</Btn>}>When a courier pays less than they collected, the parcel shows up here.</Empty></Card>}
      <div className="w2">
        {by.map((x) => { const un = x.rows.filter((r) => r.st === 'open'); return (
          <section key={x.k} className="card">
            <div className="row g12 mny-sh"><Courier k={x.k} big /><span className="grow"><Money v={x.sum} size={27} /></span>{un.length ? <Btn size="sm" onClick={() => ask(x.k, un)} icon={Copy}>Message</Btn> : <Tag tone="move">Asked today</Tag>}</div>
            {x.rows.map((r) => (
              <button type="button" key={r.id} className="li li-sep" onClick={() => app.open(<SettleSheet x={r} onAsk={(y) => ask(x.k, [y])} onSet={setOne} />)}>
                <City c={r.city} size={26} />
                <span className="grow"><b className="b7 cut" style={{ display: 'block' }}>{r.who}</b><span className="t-sm muted">#{r.id} · {r.at}</span></span>
                <span className="col g4" style={{ alignItems: 'flex-end' }}><span className="t-sm"><span className="muted">paid</span> <b className="code" style={{ fontSize: 19 }}>{fmt(r.paid)}</b> <span className="muted">of</span> <b className="code" style={{ fontSize: 19 }}>{fmt(r.due)}</b></span>
                  <span className="mny-got" aria-hidden="true"><i style={{ width: `${(r.paid / r.due) * 100}%` }} /></span></span>
              </button>
            ))}
          </section>
        ); })}
      </div>
      {closed.length > 0 && (
        <Card pad={false}><button type="button" className="li" aria-expanded={old} onClick={() => setOld(!old)}><CheckCheck size={21} className="muted" /><span className="grow b6">{closed.length} settled, Rs {fmt(closed.reduce((a, x) => a + x.miss, 0))}</span><span className="muted t-sm b6">{old ? 'Hide' : 'Show'}</span></button>
          {old && closed.map((x) => <div key={x.id} className="li li-sep"><Courier k={x.courier} /><span className="grow"><b className="b6">#{x.id}</b><span className="li-s" style={{ display: 'block' }}>{END[x.st]}{x.why ? `: ${x.why.toLowerCase()}` : ''}</span></span><Money v={x.miss} size={20} /><IconBtn sm icon={RotateCcw} label={`Open #${x.id} again`} onClick={() => put('short', x.id, undefined)} /></div>)}</Card>
      )}
    </Screen>
  );
}

/* ------------------------------------------------- records that disagree */
function ScanSheet({ x, onYes }) {
  const app = useApp();
  return (
    <Sheet title="Was it the wrong scan?" sub={`#${x.id} · ${x.who}`} foot={<><Btn grow onClick={app.close}>Not sure</Btn><Btn kind="ink" grow onClick={() => { app.close(); onYes(); }}>Yes, undo the scan</Btn></>}>
      <p className="t-md">Look for the parcel on your returns shelf first. If it is not there, somebody scanned another box.</p>
      <p className="t-md">The order then counts as delivered and paid again{x.blocked ? `, and ${x.who} can order again` : ''}.</p>
    </Sheet>
  );
}
export function ReviewOrders() {
  const app = useApp();
  const { m, put, set } = useMoney();
  const [st, tear] = useTear(); const [k, setK] = useState('all');
  const open = CASES.filter((x) => !m.cases[x.id]); const list = open.filter((x) => k === 'all' || x.kind === k); const solved = CASES.length - open.length;
  const total = open.reduce((a, x) => a + x.v, 0);
  const solve = (x, how, text) => tear(x.id, () => {
    put('cases', x.id, how); const add = x.kind === 'short' && how === 'fix';
    if (add) set((y) => ({ moved: [...y.moved, { id: x.id, courier: x.courier, due: 4500, paid: 2250, at: '4 Dec', who: x.who, city: x.city }] }));
    app.toast(text, { undo: () => { put('cases', x.id, null); if (add) set((y) => ({ moved: y.moved.filter((z) => z.id !== x.id) })); } });
  });
  const fix = (x) => (x.kind === 'late'
    ? app.open(<MessageSheet title={`Ask ${COURIERS[x.courier].name}`} sub={`#${x.id}, Rs ${fmt(x.v)}`} text={`Assalam o alaikum ${COURIERS[x.courier].name} team,\n\nParcel #${x.id} came back to us on 2 Dec. On 8 Dec you paid us Rs ${fmt(x.v)} for it as delivered.\n\nWhich one is right? If it was a mistake, please take it off the next payment.\n\nThank you.\nMeher Lane, Finance`} onCopy={() => solve(x, 'fix', x.done)} />)
    : solve(x, 'fix', x.done));
  const other = (x) => app.open(<ActionSheet title={`#${x.id}, ${x.who}`} items={[
    x.kind === 'back' || x.kind === 'late' ? { label: 'It was the wrong scan', icon: ScanLine, sub: 'The customer has it, the payment is right', onClick: () => app.open(<ScanSheet x={x} onYes={() => solve(x, 'scan', `Scan undone. #${x.id} counts as delivered`)} />) } : { label: 'The payment is right', icon: BadgeCheck, sub: `The customer only owed Rs ${fmt(x.v)}`, onClick: () => solve(x, 'ok', `#${x.id} closed at Rs ${fmt(x.v)}`) },
    x.blocked && !m.cases[`u${x.id}`] ? { label: `Unblock ${x.who}`, icon: UserCheck, sub: 'Blocked by itself when the parcel came back', onClick: () => { put('cases', `u${x.id}`, 1); app.toast(`${x.who} can order again`, { undo: () => put('cases', `u${x.id}`, null) }); } } : null,
  ]} />);
  return (
    <Screen title="To review" sub="Orders whose records disagree">
      {open.length > 0 && <div className="mny-rv"><p className="t-xl b8">{open.length === 1 ? 'One order tells' : `${open.length} orders tell`} two stories. <span className="nw">Rs {fmt(total)}</span> depends on it.</p>
        <Chips value={k} onChange={setK} items={[{ id: 'all', label: 'All', n: open.length }, ...Object.keys(KINDS).map((x) => ({ id: x, label: KINDS[x], n: open.filter((y) => y.kind === x).length })).filter((x) => x.n)]} /></div>}
      <div className="w2">
        {list.map((x) => (
          <Slip key={x.id} {...st(x.id)} tone="stop" stub={<><Btn size="sm" grow={app.wide} kind="line" onClick={() => other(x)}>Something else</Btn><Btn size="sm" kind="ink" grow onClick={() => fix(x)}>{x.fix}</Btn></>}>
            <span className="row g8"><span className="code" style={{ fontSize: 20 }}>#{x.id}</span><Courier k={x.courier} /><span className="end"><Money v={x.v} size={25} /></span></span>
            <span className="row g12 mt8"><City c={x.city} size={32} /><span className="grow"><b className="b8" style={{ fontSize: 17, lineHeight: 1.25, display: 'block' }}>{x.say}</b><span className="t-sm muted">{x.who}, {CITY[x.city]}{x.blocked && !m.cases[`u${x.id}`] ? ' · blocked' : ''}</span></span></span>
            <Versus a={x.a} b={x.b} />
          </Slip>
        ))}
      </div>
      {!list.length && <Card><Empty icon={open.length ? SearchX : CheckCheck} title={open.length ? 'None of this kind' : 'All records agree'} action={open.length ? <Btn onClick={() => setK('all')}>Show all {open.length}</Btn> : <Btn to="money">Back to Money</Btn>}>{open.length ? 'The other cases still wait for you.' : `${solved ? `You solved ${solved}. ` : ''}CodesApp compares couriers, returns and payments every night and puts new cases here.`}</Empty></Card>}
    </Screen>
  );
}
