/* Check one courier statement. CodesApp has matched every parcel already, a
   person only decides about the few that do not match. */
import { useState } from 'react';
import { CheckCheck, Copy, FileText, MoreVertical, PencilLine, Trash2 } from 'lucide-react';
import { ActionSheet, Btn, Card, City, ConfirmSheet, Courier, Doc, Field, IconBtn, Link, Money, Note, Row, Screen, Search, Sheet, Slip, Toggle, fmt, useApp, useStamp } from '../../kit/index.jsx';
import { CITY, COURIERS, TODAY } from '../../data/shop.js';
import { ODD, SHOPNAME, STATEMENTS, dayAgo, moneyOf, parcelsOf } from './data.js';
import { statementsNow, useMoney } from './state.js';
import { Cuts, comes, MatchGrid, MessageSheet, PaperFoot, Versus } from './parts.jsx';

const ONLINE = 2; /* parcels of the TCS statement that were paid online, nothing to mark */
const SAYS = {
  less: { t: 'Paid Rs 500 too little', ask: 'Rs 500 goes to Paid short. The order stays open.', accept: 'The order closes at Rs 2,700. Rs 500 is lost.', hold: 'Nothing changes. It stays an open parcel.' },
  back: { t: 'Paid, but you have it back', ask: 'The question is ready to copy. The order stays “came back”.', accept: 'The order counts as delivered and paid.', hold: 'Nothing changes. The order stays “came back”.' },
};
const DID = { ask: 'You ask TCS', accept: 'You accept it', hold: 'You hold it back' };

/* ------------------------------------------------------ what differs */
function OddSlip({ o, pick, set, locked }) {
  const say = SAYS[o.kind]; const back = o.kind === 'back';
  return (
    <Slip tone={pick ? undefined : 'stop'} stub={pick ? (
      <><span className="grow"><b className="b7">{DID[pick]}</b><span className="t-sm muted" style={{ display: 'block' }}>{say[pick]}</span></span>{!locked && <Link onClick={() => set(null)}>Change</Link>}</>
    ) : <div className="row g8 grow" style={{ marginRight: 6 }}><Btn size="sm" grow onClick={() => set('ask')}>Ask TCS</Btn><Btn size="sm" grow onClick={() => set('accept')}>Accept</Btn><Btn size="sm" grow onClick={() => set('hold')}>Hold back</Btn></div>}>
      <span className="row g12"><City c={o.city} size={32} /><span className="grow"><b className="b8" style={{ display: 'block', fontSize: 17, lineHeight: 1.2 }}>{say.t}</b><span className="t-sm muted">#{o.id} · {o.who}, {CITY[o.city]}</span></span></span>
      <Versus a={['TCS says', back ? 'Delivered on 10 Dec' : 'Collected on 11 Dec', o.paid]} b={back ? ['Your warehouse', `Came back on 12 Dec, scanned by ${o.by}`] : ['Your order says', 'To collect from the customer', o.due]} />
    </Slip>
  );
}

/* ------------------------------------------------------------- sheets */
function sample(x) {
  if (x.st === 'new') { const l = parcelsOf(x.courier).filter((p) => p.st && !ODD.some((o) => o.id === p.id)); if (l.length) return l; }
  return parcelsOf('leopards').slice(330, 372).map((p, i) => ({ ...p, id: String(60980 - i * 9 - x.n % 7), d: p.d + 6 }));
}
function MatchedSheet({ x, n }) {
  const [q, setQ] = useState(''); const [c, setC] = useState(20);
  const list = sample(x).filter((p) => `${p.id} ${p.who}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet title={`${n} parcels match`} sub={`${COURIERS[x.courier].name}, ${x.span}`} flush>
      <div style={{ padding: '0 16px 10px' }}><Search placeholder="Order or name" value={q} onChange={setQ} /></div>
      {list.slice(0, c).map((p, i) => <div key={p.id} className="li li-sep"><City c={p.city} size={25} /><span className="grow"><b className="b6">{p.who}</b><span className="li-s" style={{ display: 'block' }}>#{p.id} · {dayAgo(p.d)}</span></span>{x.id === 'tcs' && (i === 3 || i === 11) ? <span className="t-sm muted">Paid online before</span> : <Money v={p.v} size={21} />}</div>)}
      {list.length > c && <button type="button" className="li li-sep mny-more" onClick={() => setC(c + 40)}>Show more</button>}
      {!list.length && <p className="muted p16">No parcel matches “{q}”.</p>}
    </Sheet>
  );
}
export function PaperSheet({ x, fix }) {
  const t = moneyOf(x);
  return (
    <Sheet title="Statement" size="wide" foot={<PaperFoot name={`${COURIERS[x.courier].name} ${x.span}`} />}>
      <Doc title="Statement of cash collected" no={x.no} lead={<Courier k={x.courier} big />}>
        <div className="kv"><div><dt>For</dt><dd>{SHOPNAME}</dd></div><div><dt>Days</dt><dd>{x.span}</dd></div><div><dt>Parcels</dt><dd>{x.n}</dd></div><div><dt>Collected</dt><dd><Money v={t.collected} size={20} /></dd></div>
          {t.rows.map(([l, v]) => <div key={l}><dt>{l}</dt><dd><Money v={-v} size={20} /></dd></div>)}
          {fix ? <div><dt>Correction: {fix.why}</dt><dd><Money v={fix.v} sign size={20} /></dd></div> : null}
          <div><dt><b className="b8" style={{ color: 'var(--ink)' }}>To your bank</b></dt><dd><Money v={t.net + (fix?.v || 0)} size={28} /></dd></div></div>
        <p className="t-sm muted mt16">Made in CodesApp on {TODAY} 2026.</p>
      </Doc>
    </Sheet>
  );
}
function FixSheet({ x, onSave }) {
  const app = useApp();
  const [v, set] = useState(''); const [why, setWhy] = useState('');
  const n = +String(v).replace(/\D/g, ''); const diff = n ? n - x.net : 0;
  return (
    <Sheet title="The bank got another amount" sub={`CodesApp expects Rs ${fmt(x.net)}`} foot={<Btn kind="go" full disabled={!diff || !why} onClick={() => { app.close(); onSave({ v: diff, why }); }}>{!diff ? 'Type the amount' : !why ? 'Say why' : `Correct by Rs ${fmt(diff)}`}</Btn>}>
      <Field label="Amount on the bank statement" mode="numeric" lead={<span className="muted">Rs</span>} value={v} onChange={set} placeholder={fmt(x.net)} hint={diff ? `Rs ${fmt(diff)} ${diff < 0 ? 'less' : 'more'} than expected` : 'The difference becomes one line on the statement'} />
      <Field label="Why" value={why} onChange={setWhy} placeholder="For example: cheque fee" />
    </Sheet>
  );
}

/* ------------------------------------------------------------- screen */
export function Statement({ id = 'tcs' }) {
  const app = useApp();
  const { s, m, set, put } = useMoney();
  const [stamp, hit] = useStamp();
  const every = statementsNow(s, m);
  const x = every.find((y) => y.id === id) || every.find((y) => y.id === 'tcs') || STATEMENTS[0];
  const c = COURIERS[x.courier].name; const tcs = x.id === 'tcs'; const applied = x.st !== 'new'; const fix = m.fix[x.id];
  const odd = tcs ? ODD : []; const left = odd.filter((o) => !m.pick[o.id]); const good = x.n - odd.length;
  const marked = good - (tcs ? ONLINE : 0) + odd.filter((o) => m.pick[o.id] === 'accept').length;
  const asks = odd.filter((o) => m.pick[o.id] === 'ask');
  const next = every.find((y) => y.st === 'new' && y.id !== x.id);
  const bank = x.net + (fix?.v || 0);
  const apply = () => hit('Applied', () => { if (tcs) app.store.set({ statement: 'applied' }); else put('applied', x.id, 1); });
  const askAll = () => app.open(<MessageSheet title={`Ask ${c}`} sub={`${asks.length} ${asks.length === 1 ? 'parcel' : 'parcels'} on statement ${x.no}`} onCopy={() => { put('pick', 'sent', 1); asks.forEach((o) => o.kind === 'less' && put('short', o.id, { st: 'asked' })); app.toast(`Message to ${c} copied`); }}
    text={`Assalam o alaikum ${c} team,\n\nAbout statement ${x.no}, ${x.span}:\n\n${asks.map((o) => (o.kind === 'less' ? `#${o.id} (${o.track}): the customer paid Rs ${fmt(o.due)}, you paid us Rs ${fmt(o.paid)}. Rs ${fmt(o.due - o.paid)} is missing.` : `#${o.id} (${o.track}): you say delivered, but the parcel came back to us on 12 Dec. Please check.`)).join('\n\n')}\n\nThank you.\n${SHOPNAME}, Finance`} />);
  const menu = () => app.open(<ActionSheet title={`${c}, ${x.span}`} items={[
    { label: 'See it as a paper', icon: FileText, sub: 'To save, print or share', onClick: () => app.open(<PaperSheet x={x} fix={fix} />) },
    { label: 'The bank got another amount', icon: PencilLine, sub: 'Add one line for the difference', onClick: () => app.open(<FixSheet x={x} onSave={(v) => { put('fix', x.id, v); app.toast('Correction added', { undo: () => put('fix', x.id, null) }); }} />) },
    !applied && app.role === 'owner' ? { label: 'Delete this statement', icon: Trash2, tone: 'stop', sub: 'Only the owner can do this', onClick: () => app.open(<ConfirmSheet title={`Delete the ${c} statement?`} yes="Delete statement" onYes={() => { put('gone', x.id, 1); app.go('statements', {}, { replace: true }); app.toast('Statement deleted'); }}>The {x.n} parcels stay open until you add it again. An applied statement cannot be deleted.</ConfirmSheet>) } : null,
  ]} />);

  const head = applied ? (
    <section className="card mny-sum">
      <span className="b6 muted">{comes(x) ? `Reaches your bank on ${x.came}` : `Reached your bank on ${x.came}`}</span>
      <div className="hero c-go"><small>Rs</small>{fmt(bank)}</div>
      <p className="t-md"><b>{marked} orders are marked paid.</b>{asks.length ? (m.pick.sent ? ` You asked ${c} today.` : ` ${asks.length} ${asks.length === 1 ? 'question' : 'questions'} for ${c}.`) : ''}</p>
      <MatchGrid n={Math.min(x.n, 300)} done bad={odd.flatMap((o, i) => (m.pick[o.id] === 'accept' ? [] : [{ at: [103, 187][i], ok: 1 }]))} />
    </section>
  ) : (
    <section className="card mny-sum">
      <div className="row base g8 wrap"><span className="hero">{good}</span><span className="t-xl b7">of {x.n} parcels match</span></div>
      <p className="t-md">{odd.length ? (left.length ? `${left.length === 2 ? 'Two do' : 'One does'} not. Decide what happens with ${left.length === 2 ? 'them' : 'it'}.` : 'All decided. You can apply it now.') : `Every parcel and the sum agree with what ${c} pays.`}</p>
      <MatchGrid n={x.n} bad={odd.map((o, i) => ({ at: [103, 187][i], ok: !!m.pick[o.id] }))} />
    </section>
  );
  const foot = applied ? (next ? <Btn kind="ink" full onClick={() => app.go('statement', { id: next.id }, { replace: true })}>Next: {COURIERS[next.courier].name}, {next.span}</Btn> : <Btn full to="statements">All statements</Btn>)
    : <Btn kind="go" full icon={left.length ? undefined : CheckCheck} disabled={left.length > 0} onClick={apply}>{left.length ? `Decide ${left.length === 2 ? 'the 2 parcels' : 'the last parcel'} first` : `Apply: mark ${marked} orders paid`}</Btn>;

  return (
    <Screen title={c} sub={`${x.span} · ${x.no}`} lead={<span className="mny-lead"><Courier k={x.courier} /></span>} foot={foot} actions={<IconBtn icon={MoreVertical} label="More" onClick={menu} />}>
      {stamp}
      <div className="w21">
        <div className="stack">
          {head}
          {applied && asks.length > 0 && !m.pick.sent && <Note action={<Btn size="sm" icon={Copy} onClick={askAll}>{asks.length === 1 ? 'Copy the question' : 'Copy both questions'}</Btn>}>{c} does not know yet. The message is ready to send.</Note>}
          {odd.length > 0 && <div className="w2">{odd.map((o) => <OddSlip key={o.id} o={o} pick={m.pick[o.id]} locked={applied} set={(v) => put('pick', o.id, v)} />)}</div>}
          {x.many && <Note>This is {x.many} statements in one, made for the accounts.</Note>}
        </div>
        <div className="stack">
          <Card title={applied ? 'How it was counted' : `What ${c} pays you`}><Cuts x={x} fix={fix} /></Card>
          <Card pad={false}>
            <Row title={`${good} parcels that match`} sub={tcs ? `${good - ONLINE} paid in cash, ${ONLINE} paid online before` : 'Order, customer and amount'} onClick={() => app.open(<MatchedSheet x={x} n={good} />)} />
            <Row title="The statement as a paper" sub="Save as PDF, print or share" onClick={() => app.open(<PaperSheet x={x} fix={fix} />)} />
            {applied && <Toggle title="In the books" sub="Copied into your accounting program" on={x.st === 'books'} set={(v) => put('books', x.id, v)} />}
          </Card>
        </div>
      </div>
    </Screen>
  );
}
