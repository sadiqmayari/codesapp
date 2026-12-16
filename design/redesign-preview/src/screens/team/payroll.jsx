/* Pay for a month: one sum, then only the people somebody should look at,
   then one button. And the payslip everybody gets from it. */
import { useState } from 'react';
import { CalendarDays, ChevronDown, Download, EyeOff, Printer, Send, X } from 'lucide-react';
import { Avatar, Btn, Card, Chip, Chips, Doc, Empty, Field, IconBtn, Link, Money, Note, Row, Screen, Seg, Sheet, Tag, Walk, useApp, useStamp } from '../../kit/index.jsx';
import { PEOPLE, person } from '../../data/shop.js';
import { count, first, isBoss, useTeam } from './data.js';
import { PAYS, extras, inWords, reasons, seen, steps, total, withAdj } from './pay.js';

const rs = (v) => `Rs ${Math.abs(v).toLocaleString('en-US')}`;
const Ink = (x) => <span style={{ color: 'var(--ink)' }}><Money {...x} /></span>;
const MONTHS = ['nov', 'oct', 'sep'];
const BEFORE = { nov: 'oct', oct: 'sep' };
const MAY = { draft: { id: 'draft', label: 'Draft', tone: 'wait' }, approved: { id: 'approved', label: 'Approved', tone: '' }, paid: { id: 'paid', label: 'Paid', tone: 'go' } };
const sumOf = (rows, k) => rows.reduce((a, x) => a + (x[k] || 0), 0);

/** What makes a month differ from the one before. The lines add up to the difference. */
function differs(now, was) {
  const isNew = (x) => !was.some((y) => y.id === x.id);
  const joined = now.filter(isNew); const old = now.filter((x) => !isNew(x));
  const off = (rows) => ['late', 'away', 'adv', 'cut'].reduce((a, k) => a + sumOf(rows, k), 0);
  const d = (k) => sumOf(now, k) - sumOf(was, k);
  return [
    ...joined.map((x) => [`${first(x.id)} started${x.why ? ', half a month' : ''}`, x.base - x.away]),
    ['Commission', d('com')], ['Extra time', d('ot')], ['Bonus', d('bonus')],
    [`${off(was) > off(old) ? 'Less' : 'More'} taken off than before`, off(was) - off(old)],
  ].filter((x) => x[1]);
}

export function Payroll() {
  const app = useApp(); const api = useTeam(); const { s, t } = api;
  const [m, setM] = useState('nov'); const [all, setAll] = useState(false); const [stamp, hit] = useStamp();
  const mon = PAYS[m]; const st = MAY[m === 'nov' ? s.payroll : 'paid']; const own = app.role === 'owner';
  const rowsOf = (k) => (k === 'nov' ? withAdj(seen(k, app.role), t.adj) : seen(k, app.role));
  const rows = rowsOf(m); const sum = total(rows); const was = BEFORE[m] ? rowsOf(BEFORE[m]) : null; const diff = was ? sum - total(was) : 0;
  const hidden = mon.rows.length - rows.length;
  const odd = rows.filter((x) => reasons(x).length); const plain = rows.filter((x) => !reasons(x).length);
  const see = (x) => app.open(<PaySheet id={x.id} m={m} />);
  const set = (v, text) => { const back = api.undo(); app.store.set({ payroll: v }); app.toast(text, { undo: back }); };
  const line = (x) => <Row key={x.id} wrap lead={<Avatar name={person(x.id).name} />} title={person(x.id).name} sub={reasons(x).join(', ') || extras(x).join(', ') || 'Basic pay only'} val={<Ink v={x.net} size={23} />} onClick={() => see(x)} chev={false} />;
  const foot = m !== 'nov' || st.id === 'paid' ? null : st.id === 'draft'
    ? <Btn kind="go" full onClick={() => hit('Approved', () => set('approved', `Approved, ${rows.length} people got their payslip`))}>Approve pay for {rows.length} people, {rs(sum)}</Btn>
    : <Btn kind="go" full onClick={() => hit('Paid', () => set('paid', 'November is marked as paid'))}>Mark {rs(sum)} as paid</Btn>;
  const head = (
    <section className="card tm-pay">
      <div className="row between"><span className="b6 muted">{mon.name}, {rows.length} people</span><Tag tone={st.tone}>{st.label}</Tag></div>
      <div className="hero"><small>Rs</small>{sum.toLocaleString('en-US')}</div>
      {was ? <p><b>{rs(diff)} {diff < 0 ? 'less' : 'more'} than {PAYS[BEFORE[m]].short}.</b> <button type="button" className="inl" onClick={() => app.open(<WhySheet m={m} now={rows} was={was} />)}>Why?</button></p> : <p>The first month in CodesApp.</p>}
      {st.id === 'approved' && <p className="tm-st">Approved today by {app.me.who}. Payslips are out and the November days are locked.{own ? <> <button type="button" className="inl" onClick={() => set('draft', 'November is open again, the payslips are hidden')}>Open it again</button></> : ' Only Hina can open it again.'}</p>}
      {st.id === 'paid' && <p className="tm-st">Paid on {mon.paid || '16 December 2026'}.{m === 'nov' && own && <> <button type="button" className="inl" onClick={() => set('draft', 'November is open again, the payslips are hidden')}>Open it again</button></>}</p>}
      {hidden > 0 && <p className="tm-st row g6"><EyeOff size={17} /> 1 person is hidden. Only Hina sees the pay of an admin.</p>}
    </section>
  );
  const also = (
    <Card title="Good to know" pad={false}>
      {m === 'nov' && <Row wrap title="Iqra is not in this month" sub="She started on 1 December. Her first pay comes with December." still />}
      <Row wrap title={`${mon.days} work days, all marked`} sub="Late and away are counted from these" to={m === 'nov' ? 'attendance-grid' : undefined} p={{ m }} still={m !== 'nov'} />
      {MONTHS.filter((k) => k !== m).map((k) => <Row key={k} title={PAYS[k].name} sub={k === 'nov' ? MAY[s.payroll].label : `Paid on ${PAYS[k].paid}`} val={<Ink v={total(rowsOf(k))} size={22} />} onClick={() => { setM(k); setAll(false); }} chev={false} />)}
    </Card>
  );
  return (
    <Screen head="team" foot={foot} actions={<IconBtn icon={Download} label="Save as a file" onClick={() => app.toast(`${mon.name} saved as a CSV file`)} />}>
      {stamp}
      {app.wide ? (
        <><div className="w21 tm-top">{head}{also}</div><PayTable rows={[...odd, ...plain]} odd={odd.length} see={see} /></>
      ) : (
        <>
          {head}
          <Card title={m === 'nov' && st.id === 'draft' ? `Look at these ${odd.length}` : 'Something special'} pad={false}>{odd.map(line)}
            <button type="button" className="li tm-fold" aria-expanded={all} onClick={() => setAll(!all)}><span className="grow"><b className="b7">{count(plain.length, 'person', 'people')}, nothing special</b></span><Money v={total(plain)} size={23} /><ChevronDown size={20} className="muted" /></button>
            {all && plain.map(line)}
          </Card>
          {also}
        </>
      )}
    </Screen>
  );
}

const COLS = [['Basic', 'base'], ['Commission', 'com'], ['Extra time', 'ot'], ['Bonus', 'bonus'], ['Late', 'late', 1], ['Away', 'away', 1], ['Advance', 'adv', 1], ['Taken off', 'cut', 1]];
function PayTable({ rows, odd, see }) {
  const cols = COLS.filter(([, k]) => sumOf(rows, k) > 0);
  const cell = (v, minus) => (v ? `${minus ? '−' : ''}${v.toLocaleString('en-US')}` : <span className="muted">·</span>);
  return (
    <section className="card scroll-x"><table className="tbl tm-tbl">
      <thead><tr><th>Person</th>{cols.map(([l]) => <th key={l} className="r">{l}</th>)}<th className="r">To pay, Rs</th></tr></thead>
      <tbody>{rows.map((x, i) => <tr key={x.id} className={`tap ${i === odd ? 'tm-cut' : ''}`} onClick={() => see(x)}><td><span className="row g8"><Avatar name={person(x.id).name} size="xs" /><span><b className="b7">{person(x.id).name}</b>{reasons(x).length > 0 && <span className="t-sm muted" style={{ display: 'block', lineHeight: 1.2 }}>{reasons(x).join(', ')}</span>}</span></span></td>{cols.map(([l, k, minus]) => <td key={l} className="r num">{cell(x[k], minus)}</td>)}<td className="r"><span className="code" style={{ fontSize: 21 }}>{x.net.toLocaleString('en-US')}</span></td></tr>)}</tbody>
      <tfoot><tr><td><b className="b8">{rows.length} people</b></td>{cols.map(([l, k, minus]) => <td key={l} className="r num b7">{cell(sumOf(rows, k), minus)}</td>)}<td className="r"><span className="code" style={{ fontSize: 24 }}>{total(rows).toLocaleString('en-US')}</span></td></tr></tfoot>
    </table></section>
  );
}
function WhySheet({ m, now, was }) {
  const d = differs(now, was);
  return (
    <Sheet title={`${PAYS[m].short} against ${PAYS[BEFORE[m]].short}`} sub={`${rs(total(was))}, then ${rs(total(now))}`}>
      <dl className="kv">{d.map(([l, v]) => <div key={l}><dt style={{ color: 'var(--ink)' }}>{l}</dt><dd><Money v={v} sign size={22} /></dd></div>)}
        <div><dt><b className="b8" style={{ color: 'var(--ink)' }}>Together</b></dt><dd><Money v={total(now) - total(was)} sign size={28} /></dd></div></dl>
    </Sheet>
  );
}

/* ------------------------------------------------------- the pay of one person */
const ADD = { bonus: { id: 'bonus', label: 'Bonus', say: 'Add', ex: ['Best seller', 'Worked on a holiday'] }, cut: { id: 'cut', label: 'Take off', say: 'Take off', ex: ['Broken phone', 'Paid too much before'] }, adv: { id: 'adv', label: 'Advance', say: 'Take back', ex: ['Advance from 10 November'] } };
function PaySheet({ id, m }) {
  const app = useApp(); const api = useTeam(); const { s, t } = api;
  const [add, setAdd] = useState(false); const [kind, setKind] = useState('bonus'); const [v, setV] = useState(''); const [why, setWhy] = useState('');
  const x = (m === 'nov' ? withAdj(PAYS[m].rows, t.adj) : PAYS[m].rows).find((r) => r.id === id); const p = person(id); const n = first(id);
  const open = m === 'nov' && s.payroll === 'draft'; const me = id === app.me.id; const k = ADD[kind]; const num = parseInt(v.replace(/\D/g, ''), 10) || 0; const much = kind !== 'bonus' && num > x.net;
  const save = () => { const back = api.undo(); api.set((y) => ({ adj: [...y.adj, { who: id, kind, v: num, why }] })); setAdd(false); setV(''); setWhy(''); app.toast(`${k.label} for ${n} saved`, { undo: back }); };
  const foot = add ? <div className="row g8"><Btn onClick={() => setAdd(false)}>Back</Btn><Btn kind="go" grow disabled={!num || !why || much} onClick={save}>{!num ? 'Type the amount' : much ? `${n} only gets ${rs(x.net)}` : !why ? 'Say why' : `${k.say} ${rs(num)}`}</Btn></div>
    : open ? <div className="row g8 tm-two"><Btn grow to="attendance-grid" p={{ m, who: id }}>See the days</Btn>{me ? <Btn grow disabled>Hina changes yours</Btn> : <Btn kind="ink" grow onClick={() => setAdd(true)}>Add or take off</Btn>}</div>
      : <Btn full to="payslip" p={{ id, m }}>See the payslip</Btn>;
  return (
    <Sheet title={add ? `Change ${n}’s pay` : p.name} sub={add ? `Now ${rs(x.net)} for ${PAYS[m].short}` : `${p.role}, ${PAYS[m].name}`} foot={foot}>
      {add ? (
        <>
          <Seg items={Object.values(ADD)} value={kind} onChange={setKind} />
          <Field label="How much" value={v} onChange={setV} mode="numeric" lead={<span className="muted">Rs</span>} placeholder="2,000" hint={num && !much ? `${n} gets ${rs(x.net + (kind === 'bonus' ? num : -num))} then.` : undefined} />
          <div className="col g8"><Field label="Why" value={why} onChange={setWhy} placeholder={k.ex[0]} hint={`${n} reads this on the payslip.`} /><div className="row wrap g8">{k.ex.map((q) => <Chip key={q} sm onClick={() => setWhy(q)}>{q}</Chip>)}</div></div>
        </>
      ) : (
        <>
          <Walk rows={steps(x)} fmt={(v) => rs(v)} />
          {(x.adj || []).map((a, i) => <div key={i} className="row between t-sm"><span><b>{ADD[a.kind].label}, {rs(a.v)}:</b> {a.why}</span>{open && <IconBtn icon={X} label="Remove" onClick={() => { const back = api.undo(); api.set((y) => ({ adj: y.adj.filter((z) => z !== a) })); app.toast('Removed', { undo: back }); }} />}</div>)}
          {x.com > 0 && <Link to="commissions">How the commission is made up</Link>}
          {!open && m === 'nov' && <Note>November is approved, so it cannot change. {app.role === 'owner' ? 'Open it again first.' : 'Only Hina can open it again.'}</Note>}
        </>
      )}
    </Sheet>
  );
}

/* ---------------------------------------------------------------- payslip */
export function Payslip({ id, m: m0 }) {
  const app = useApp(); const { s, t } = useTeam(); const boss = isBoss(app); const draft = s.payroll === 'draft';
  const who = boss ? (PEOPLE.some((p) => p.id === id && p.pay) ? id : 'sana') : app.me.id; const p = person(who);
  const [m, setM] = useState(m0 || (draft && !boss ? 'oct' : 'nov'));
  const rowOf = (k) => (k === 'nov' ? withAdj(PAYS.nov.rows, t.adj) : PAYS[k].rows).find((x) => x.id === who);
  const secret = p.role === 'Admin' && app.role !== 'owner';
  const waits = m === 'nov' && draft; const x = rowOf(m); const name = boss ? first(who) : 'You';
  const list = MONTHS.filter((k) => rowOf(k));
  const paper = secret ? <div className="card"><Empty icon={EyeOff} title="Only the owner sees this one">{first(who)} is an admin. You can see the days of {first(who)}, but not the pay.</Empty></div>
    : !x ? <div className="card"><Empty icon={CalendarDays} title={`No payslip for ${PAYS[m].short}`}>{name === 'You' ? 'You were' : `${name} was`} not in the team then.</Empty></div>
      : waits && !boss ? <div className="card"><Empty icon={CalendarDays} title="November waits for approval">Kamran or Hina say yes, then your payslip is here and you get a message. Usually on the 2nd.</Empty></div>
        : <Slippy x={x} m={m} p={p} state={m === 'nov' ? s.payroll : 'paid'} />;
  return (
    <Screen title={boss ? `Payslip of ${first(who)}` : 'Your payslips'} sub={p.role} actions={x && !secret && !(waits && !boss) ? <><IconBtn icon={Printer} label="Print" onClick={() => app.note('Print')} /><IconBtn icon={Download} label="Save as PDF" onClick={() => app.toast(`Payslip ${PAYS[m].name} saved as PDF`)} /></> : null}
      foot={boss && x && !secret && !waits ? <Btn kind="ink" full icon={Send} onClick={() => app.toast(`Sent to ${first(who)} again`)}>Send it to {first(who)} again</Btn> : null}>
      {!secret && !app.wide && <Chips items={MONTHS.map((k) => ({ id: k, label: PAYS[k].short }))} value={m} onChange={setM} />}
      {!secret && waits && boss && x && <Note tone="wait" action={<Btn size="sm" to="payroll">Go to payroll</Btn>}>A draft. {first(who)} sees it once November is approved.</Note>}
      {app.wide && !secret ? <div className="w21">{paper}<Card title="All payslips" pad={false}>{list.map((k) => { const w = k === 'nov' && draft; return <Row key={k} title={PAYS[k].name} on={k === m} sub={w ? 'Waits for approval' : k === 'nov' && s.payroll === 'approved' ? 'Approved, not paid yet' : `Paid on ${PAYS[k].paid || '16 December 2026'}`} val={w && !boss ? null : <Ink v={rowOf(k).net} size={22} />} onClick={() => setM(k)} chev={false} />; })}</Card></div> : paper}
      {!secret && !boss && m === 'oct' && waits === false && draft && !app.wide && <p className="t-sm muted c">November is not approved yet.</p>}
    </Screen>
  );
}
function Slippy({ x, m, p, state }) {
  const mon = PAYS[m]; const rows = steps(x); const plus = [rows[0], ...rows.filter((r) => r.v > 0)]; const minus = rows.filter((r) => r.v < 0);
  const came = mon.days - (x.why ? 12 : x.awayN || 0);
  const part = (title, list, sumv) => <section><h3>{title}</h3><dl className="kv">{list.map((r) => <div key={r.label}><dt>{r.label}</dt><dd><Money v={Math.abs(r.v ?? r.total)} size={22} /></dd></div>)}<div className="sum"><dt>Together</dt><dd><Money v={sumv} size={24} /></dd></div></dl></section>;
  return (
    <Doc title={`Payslip, ${mon.name}`} lead={<b className="tm-shop">Meher Lane</b>}>
      <div className="tm-slip">
        <p className="row between base"><span><b className="b8">{p.name}</b><span className="muted"> {p.role}</span></span><span className="muted">{came} of {mon.days} days paid</span></p>
        {part('Earned', plus, plus.reduce((a, r) => a + (r.v ?? r.total), 0))}
        {minus.length > 0 && part('Taken off', minus, minus.reduce((a, r) => a - r.v, 0))}
        {(x.adj || []).map((a, i) => <p key={i} className="t-sm muted">{ADD[a.kind].label}: {a.why}</p>)}
        <div className="tm-net"><span className="b7">{state === 'paid' ? 'Paid to the bank' : 'To pay'}</span><Money v={x.net} size={46} /><span className="muted t-sm">{inWords(x.net)[0].toUpperCase()}{inWords(x.net).slice(1)} rupees</span></div>
        <p className="t-sm muted">{state === 'paid' ? `Paid on ${mon.paid || '16 December 2026'}.` : state === 'approved' ? 'Approved on 16 December 2026, the money follows.' : 'Draft, not approved yet.'} Made in CodesApp.</p>
      </div>
    </Doc>
  );
}
