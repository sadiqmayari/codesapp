/* One person, one day, as a proof: when, where, and what is odd about it. */
import { useState } from 'react';
import { CalendarDays, CalendarOff, Clock3, Settings2, ShieldCheck, Smartphone, Wifi } from 'lucide-react';
import { Avatar, Btn, Card, Chip, Field, IconBtn, MapStamp, Note, Options, Row, Screen, Sheet, Timeline, useApp } from '../../kit/index.jsx';
import { person, staff } from '../../data/shop.js';
import { Axis, Clock, DayBar, FarMap, Lines, Mark, Strip } from './bits.jsx';
import { GRACE, MON, RELAXED, WORD, askOf, dayName, dayOf, dur, first, hm, isBoss, leftOf, monthOf, useTeam, wday } from './data.js';

const WIFI = { 'Main office': 'office WiFi', Warehouse: 'warehouse WiFi' };
const VERDICT = { P: 'On time', A: 'Did not come', V: 'On leave', H: 'Half day', O: 'Day off', N: 'Not started yet' };
function verdict(x) {
  if (x.k === 'L') return [`${x.late} minutes late`, 'wait'];
  if (x.auto) return ['Forgot to check out', 'wait'];
  if (x.k === 'P' && x.sh.flex) return [`${dur(x.work)} worked`, ''];
  return [VERDICT[x.k] || 'Not in the team yet', x.k === 'A' ? 'stop' : ''];
}

/** What is worth knowing about a day, in words. Empty when all is normal. */
function notes(x, t, req, go) {
  const name = first(x.id); const out = [];
  if (x.k === 'L') {
    const late = monthOf(t, x.id, x.m).days.filter((y) => y.k === 'L' && y.d <= x.d); const before = late.slice(0, -1);
    out.push([Clock3, before.length
      ? <>Late day number {late.length} in {MON[x.m].name}, {dur(late.reduce((a, y) => a + y.late, 0))} together. The others: {before.map((y, i) => <span key={y.d}>{i > 0 && (i === before.length - 1 ? ' and ' : ', ')}<button type="button" className="inl" onClick={() => go(y.d)}>{dayName(y.d, x.m)}</button></span>)}.</>
      : `The first late day in ${MON[x.m].name}.`]);
  }
  if (x.refused && !x.refused.far) out.push([ShieldCheck, `At ${x.refused.at} the phone was not sure where it was. The app asked to try again, and it worked at ${hm(x.in)}.`]);
  if (x.auto) out.push([Smartphone, `${name} never checked out. The day closed on its own at ${hm(x.out)}, when the app was last used.`]);
  if (x.extra) out.push([Clock3, `${dur(x.extra)} more than planned. It is paid as extra time.`]);
  if (x.sh.flex) out.push([Clock3, `${name} has no fixed start. 8 hours a day are enough, so there is no late.`]);
  if (RELAXED.includes(x.id)) out.push([Clock3, `${name} may come late. It is never marked and costs no pay.`]);
  if (x.k === 'H') out.push([Clock3, 'Agreed the day before. Half a day of pay is taken off.']);
  if (x.k === 'A' && !req) out.push([CalendarOff, `${name} did not write. One day of pay is taken off.`]);
  if (x.k === 'V') out.push([CalendarOff, `${x.fix?.why || 'Paid leave'}. ${leftOf(x.id)} paid days left this year.`]);
  if (x.fix?.in != null || x.fix?.out != null) out.push([Settings2, `Times changed by ${x.fix.by}. Why: ${x.fix.why.toLowerCase()}.`]);
  return out;
}
function happened(x) {
  return [
    ...(x.fix ? [{ t: x.fix.k === 'V' ? `Marked as ${(x.fix.why || 'leave').toLowerCase()}` : 'Times changed', s: `Just now, by ${x.fix.by}` }] : []),
    ...(x.today && x.in != null ? [{ t: 'Still at work', s: 'Last seen in CodesApp at 12:37' }] : []),
    ...(x.out != null ? [{ t: x.auto ? 'The day closed on its own' : 'Checked out', s: hm(x.out) }] : []),
    ...(x.in != null ? [{ t: 'Checked in', s: `${hm(x.in)}, ${x.wifi ? `on the ${WIFI[x.place]}` : `${x.m2} m from the door`}` }] : []),
    ...(x.refused ? [{ t: 'Check-in refused', s: `${x.refused.at}, ${x.refused.far ? `${x.refused.far} away` : 'place not clear'}` }] : []),
  ];
}
function Where({ x }) {
  const h = 116;
  if (x.in == null) return null;
  return (
    <section className="card tm-proof">
      {x.refused?.far ? <FarMap far={x.refused.far} h={h} /> : !x.wifi && <MapStamp h={h} r={40} />}
      {x.wifi ? <p className="row g12"><Wifi size={26} /><span><b>Checked in on the {WIFI[x.place]}</b><span className="muted t-sm" style={{ display: 'block' }}>It only reaches phones inside the building</span></span></p>
        : <p><b>{hm(x.in)}, {x.place.toLowerCase()}.</b> {x.m2} m from the door. The phone was sure to {6 + (x.m2 % 9)} m.</p>}
    </section>
  );
}

export function PersonDay({ id, d: d0 = 16, m = 'dec' }) {
  const app = useApp();
  const api = useTeam();
  const boss = isBoss(app);
  const who = boss ? (staff.some((p) => p.id === id) ? id : 'nida') : app.me.id;
  const [d, setD] = useState(d0);
  const p = person(who); const name = first(who); const mon = MON[m];
  const x = dayOf(api.t, who, d, m);
  const [v, tone] = verdict(x);
  const req = api.s.requests.find((r) => { const a = askOf(r); return r.who === who && a.m === m && (a.d ?? a.from) === d; });
  const odd = notes(x, api.t, req, setD);
  const log = happened(x);
  const real = 'PLHAV'.includes(x.k);
  const locked = m === 'nov' && api.s.payroll !== 'draft'; /* the pay of that month is already approved */
  const foot = !real ? null : locked ? <Btn full disabled>{mon.name} is approved, its days are locked</Btn> : !boss ? <Btn kind="ink" full to="requests" p={{ add: 'fix', d }}>Ask to fix this day</Btn>
    : who === app.me.id ? <Btn full disabled>Hina changes your own days</Btn>
      : <div className="row g8 tm-two"><Btn grow onClick={() => app.open(<LeaveSheet x={x} api={api} />)}>{x.k === 'V' ? 'Change leave' : 'Mark as leave'}</Btn><Btn kind="ink" grow onClick={() => app.open(<TimesSheet x={x} api={api} />)}>{x.in == null ? `${name} was here` : 'Change the times'}</Btn></div>;
  const body = (
    <>
      <section className="card tm-v">
        <span className="muted b6">{wday(d, m)} {d} {mon.name}</span>
        <h2 className={tone ? `c-${tone}` : ''}>{v}</h2>
        {real && <div className="tm-one"><Axis now={x.today} /><div><Lines now={x.today} /><DayBar x={x} big label={`Planned ${x.sh.text}${x.in != null ? `, came at ${hm(x.in)}` : ''}`} /></div></div>}
        {x.in != null && <dl className="tm-io"><div><dt>Came</dt><dd>{hm(x.in)}</dd></div><div><dt>Left</dt><dd>{x.out == null ? <span className="tm-still">still here</span> : hm(x.out)}</dd></div><div><dt>{x.out == null ? 'So far' : 'Worked'}</dt><dd>{dur(x.work)}</dd></div></dl>}
        {x.in == null && <p className="muted">{x.k === 'O' ? 'Nobody works on Sunday.' : x.sh.flex ? 'No fixed hours.' : `Planned from ${x.sh.text}.`}</p>}
      </section>
      {req && <Note tone="wait" action={<Btn size="sm" to="requests">{boss ? 'Answer it' : 'See it'}</Btn>}><b>{boss ? `${name} asked` : 'You asked'} about this day.</b> {askOf(req).why}.</Note>}
      <div className="w2">
        <Where x={x} />
        {odd.length > 0 && <Card title="Worth knowing" pad={false}>{odd.map(([I, t], i) => <div className="li tm-odd" key={i}><I size={21} className="muted" /><span className="grow">{t}</span></div>)}</Card>}
        {(x.fix || x.refused) && <Card title="What happened"><div style={{ paddingTop: 4 }}><Timeline items={log} /></div></Card>}
      </div>
    </>
  );
  return (
    <Screen title={boss ? p.name : 'Your day'} sub={`${p.role}, ${x.sh.flex ? 'any time' : x.sh.text}`} foot={foot}
      under={<div className="tm-under"><Strip on={`${who}${d}`}>
        {Array.from({ length: mon.last }, (_, i) => i + 1).map((n) => { const y = dayOf(api.t, who, n, m); if (y.k === '.') return null; return (
          <button type="button" key={n} className={`tm-d ${y.k === 'O' ? 'off' : ''}`} aria-pressed={n === d} aria-label={`${dayName(n, m)}, ${WORD[y.k]}`} onClick={() => setD(n)}><span>{wday(n, m).slice(0, 2)}</span><b>{n}</b><Mark k={y.k} size={13} /></button>
        ); })}
      </Strip></div>}
      actions={boss ? <IconBtn icon={CalendarDays} label="The whole month" to="attendance-grid" p={{ who, m }} /> : null}>
      {app.wide && boss ? (
        <div className="w12 tm-pick"><Card pad={false}>{staff.map((q) => { const y = dayOf(api.t, q.id, d, m); return <Row key={q.id} lead={<Avatar name={q.name} size="s" />} title={q.name} on={q.id === who} trail={<span className="row g6 t-sm muted nw">{y.k === 'L' ? `${y.late} min` : y.k === 'P' ? hm(y.in) : WORD[y.k]}<Mark k={y.k} /></span>} onClick={() => app.go('person-day', { id: q.id, d, m }, { replace: true })} />; })}</Card><div className="stack">{body}</div></div>
      ) : body}
    </Screen>
  );
}

/* ---------------------------------------------------------- change a day */
function TimesSheet({ x, api }) {
  const app = useApp(); const name = first(x.id);
  const start = x.sh.start ?? 600; const end = x.sh.end ?? 1080; const open = x.today;
  const [a, setA] = useState(x.in ?? start); const [b, setB] = useState(x.out ?? end);
  const [why, setWhy] = useState('');
  const late = x.sh.flex ? 0 : a - start; const bad = !open && b <= a;
  const save = () => {
    const back = api.undo();
    api.setDay(x.id, x.d, x.m, { k: x.in == null ? 'P' : undefined, in: a, out: open ? undefined : b, why, by: app.me.who });
    app.close(); app.toast(`${dayName(x.d, x.m)} changed, ${name} sees it`, { undo: back });
  };
  return (
    <Sheet title={`When was ${name} here?`} sub={dayName(x.d, x.m)} foot={<Btn kind="go" full disabled={!why || bad} onClick={save}>{bad ? 'Left must be after came' : why ? `Save ${hm(a)}${open ? '' : ` to ${hm(b)}`}` : 'Say why first'}</Btn>}>
      <div className="grid2"><Clock label="Came" v={a} set={setA} />{open ? <div className="fld"><span>Left</span><span className="inp">Still here</span></div> : <Clock label="Left" v={b} set={setB} />}</div>
      <p>{late > GRACE ? <>Then {name} was <b>{late} minutes late</b>.</> : x.sh.flex ? <>That makes <b>{dur(Math.max(0, (open ? 760 : b) - a))}</b>.</> : <>Then {name} was <b>on time</b>{open ? '' : <> and worked <b>{dur(Math.max(0, b - a))}</b></>}.</>}</p>
      <div className="col g8"><Field label="Why" value={why} onChange={setWhy} placeholder="Phone was empty" hint={`${name} sees this with your name.`} />
        <div className="row wrap g8">{['Forgot to check in', 'Phone was empty', 'At the courier'].map((t) => <Chip key={t} sm onClick={() => setWhy(t)}>{t}</Chip>)}</div></div>
    </Sheet>
  );
}
function LeaveSheet({ x, api }) {
  const app = useApp(); const name = first(x.id); const left = leftOf(x.id);
  const [v, set] = useState('Sick leave');
  const save = () => { const back = api.undo(); api.setDay(x.id, x.d, x.m, { k: v === 'Half day' ? 'H' : 'V', why: v, by: app.me.who }); app.close(); app.toast(`${name}: ${v.toLowerCase()} on ${dayName(x.d, x.m)}`, { undo: back }); };
  return (
    <Sheet title={`${name} was away`} sub={dayName(x.d, x.m)} foot={<Btn kind="go" full onClick={save}>Mark as {v.toLowerCase()}</Btn>}>
      <Options value={v} onChange={set} options={[{ id: 'Sick leave', label: 'Sick leave', sub: 'Paid, the leave days stay as they are' }, { id: 'Paid leave', label: 'Paid leave', sub: `${left} days left, ${left - 1} after this` }, { id: 'Unpaid leave', label: 'Not paid', sub: 'One day of pay is taken off' }, { id: 'Half day', label: 'Half day', sub: 'Half a day of pay is taken off' }]} />
    </Sheet>
  );
}
