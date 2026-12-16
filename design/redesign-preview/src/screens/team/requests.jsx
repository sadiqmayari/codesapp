/* Leave and fixes. Whoever answers sees a question with everything needed to answer it.
   Whoever asks sees what is left and what was said. */
import { useEffect, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { Avatar, Btn, Card, Chip, Field, IconBtn, MonthGrid, Note, Row, Screen, Seg, Sheet, Tag, useApp } from '../../kit/index.jsx';
import { person, staff } from '../../data/shop.js';
import { CONTENT } from '../../data/facts.js';
import { Axis, Clock, DayBar, Lines, Mark, Strip } from './bits.jsx';
import { MON, WORD, YEAR_LEAVE, andList, answer, askOf, count, dayName, dayOf, dur, first, freeDay, hm, isBoss, leftOf, monthOf, range, spell, useTeam, wday, workDays } from './data.js';

/** Paid days left, with the leave that was approved just now taken off. */
const leftNow = (t, id) => leftOf(id) - Object.entries(t.days).filter(([k, v]) => k.startsWith(`${id}-`) && v.k === 'V' && v.why === 'Paid leave').length;
const she = (id) => (['hamza', 'bilal', 'adeel', 'usman', 'tariq', 'kamran', 'saad'].includes(id) ? ['he', 'his'] : ['she', 'her']);
const ago = (at) => (at === 'now' ? 'just now' : `${at} ago`);

/* ------------------------------------------------- one question, one answer */
function question(a, n) {
  if (a.type === 'fix') return a.in != null && a.out != null ? `Was ${n} here from ${hm(a.in)} to ${hm(a.out)} on ${wday(a.d, a.m)}?` : a.in != null ? `Did ${n} come at ${hm(a.in)} on ${wday(a.d, a.m)}?` : `Did ${n} stay until ${hm(a.out)} on ${wday(a.d, a.m)}?`;
  if (a.kind === 'Sick') return a.from === a.to ? `Is ${a.from === 16 && a.m === 'dec' ? 'today' : dayName(a.from, a.m)} sick leave for ${n}?` : `Sick leave for ${n}, ${spell(a)}?`;
  if (a.kind === 'Half day') return `Half a day off for ${n}, ${spell(a)}?`;
  return `Can ${n} be away ${a.from === a.to ? 'on' : 'from'} ${spell(a)}?`;
}
/** The week around the days somebody asks for. */
function Week({ a }) {
  const m = MON[a.m]; const start = a.from - ((a.from - 1 + m.first) % 7);
  return (
    <div className="tm-wk">{Array.from({ length: 7 }, (_, i) => start + i).map((d) => {
      const there = d >= 1 && d <= m.days; const free = there && freeDay(d, a.m); const on = d >= a.from && d <= a.to;
      return <span key={d} className={`${on && !free ? 'on' : ''} ${free ? 'free' : ''}`}>{there && <><small>{wday(d, a.m).slice(0, 2)}</small><b>{d}</b></>}{there && free && free !== 'Sunday' && <em>free</em>}</span>;
    })}</div>
  );
}
/** What somebody has to know before they say yes. Lines of [text, tone]. */
function facts(r, a, t, reqs, go) {
  const n = first(r.who); const [he, his] = she(r.who); const role = person(r.who).role;
  if (a.type === 'fix') {
    const x = dayOf(t, r.who, a.d, a.m); const mate = staff.filter((p) => p.role === role && p.id !== r.who && dayOf(t, p.id, a.d, a.m).out != null).sort((p, q) => dayOf(t, q.id, a.d, a.m).out - dayOf(t, p.id, a.d, a.m).out)[0];
    const plus = a.out != null && x.out != null ? a.out - x.out : 0;
    return [
      x.auto && <>{n} did not check out, so the day closed on its own at {hm(x.out)}.</>,
      a.out != null && mate && <>{first(mate.id)} from the same team checked out at <b>{hm(dayOf(t, mate.id, a.d, a.m).out)}</b>.</>,
      plus > 0 && <>Adds <b>{plus} minutes</b>. {plus < 30 ? 'Too short to count as extra time, so pay stays the same.' : `${dur(plus)} of extra time is paid.`}</>,
    ].filter(Boolean);
  }
  const days = workDays(a).length; const left = leftNow(t, r.who);
  const same = staff.filter((p) => p.role === role && p.id !== r.who);
  const off = same.filter((p) => range(a).some((d) => dayOf(t, p.id, d, a.m).k === 'V') || reqs.some((q) => { const b = askOf(q); return q.who === p.id && b.type === 'leave' && b.m === a.m && b.from <= a.to && b.to >= a.from; }));
  const here = same.filter((p) => !off.includes(p)).map((p) => first(p.id));
  if (a.kind === 'Sick') {
    const shoot = CONTENT.find((c) => c.by === n && c.at?.startsWith('Today'));
    return [
      <>{his[0].toUpperCase() + his.slice(1)} first sick day this year. It is paid and takes nothing from {his} leave.</>,
      shoot && <><b>{shoot.at.replace('Today ', '')} today has nobody:</b> <button type="button" className="inl" onClick={() => go('content-item', { id: shoot.id })}>{shoot.t}</button></>,
    ].filter(Boolean);
  }
  const hol = range(a).find((d) => (freeDay(d, a.m) || 'Sunday') !== 'Sunday');
  return [
    a.kind === 'Paid' ? <><b>{count(days, 'day')} of leave.</b> {he[0].toUpperCase() + he.slice(1)} has {left} left, {left - days} after this.</> : <><b>{count(days, 'day')}, not paid.</b> It comes off the {MON[a.m].name} pay.</>,
    off.length ? <span className="c-wait b6">{andList(off.map((p) => first(p.id)))} {off.length > 1 ? 'are' : 'is'} away then too.</span> : here.length ? <>{andList(here)} {here.length > 1 ? 'are' : 'is'} there on those days.</> : <>Nobody else does this work. Plan {his} days before.</>,
    hol && <>{dayName(hol, a.m)} is {freeDay(hol, a.m)}, free for everybody.</>,
  ].filter(Boolean);
}
const yes = (a) => (a.type === 'fix' ? `Yes, ${[a.in, a.out].filter((v) => v != null).map(hm).join(' to ')}` : a.kind === 'Sick' ? 'Yes, sick leave' : a.kind === 'Half day' ? 'Yes, half a day' : `Yes, ${count(workDays(a).length, 'day')}`);

function Ask({ r, api }) {
  const app = useApp();
  const { t, s } = api; const a = askOf(r); const n = first(r.who); const own = r.who === app.me.id;
  const x = a.type === 'fix' || (a.from === 16 && a.m === 'dec') ? dayOf(t, r.who, a.d ?? a.from, a.m) : null;
  return (
    <article className="card tm-ask">
      <div className="row g8 t-sm muted"><Avatar name={person(r.who).name} size="s" /><span className="grow"><b className="b7" style={{ color: 'var(--ink)' }}>{person(r.who).name}</b>, {person(r.who).role}</span><span>{ago(r.at)}</span></div>
      <h2>{question(a, n)}</h2>
      <p className="tm-why">&ldquo;{a.why}&rdquo;</p>
      {a.type === 'leave' && !x ? <Week a={a} /> : (
        <button type="button" className="tm-askd" aria-label={`See ${dayName(x.d, x.m)}`} onClick={() => app.go('person-day', { id: r.who, d: x.d, m: x.m })}><Axis now={x.today} /><span className="tm-askb"><Lines now={x.today} /><DayBar x={x} big add={a.out != null && x.out != null && a.out > x.out ? [x.out, a.out] : null} label={`Planned ${x.sh.text}`} /></span></button>
      )}
      <ul className="tm-facts">{facts(r, a, t, s.requests, app.go).map((f, i) => <li key={i}>{f}</li>)}</ul>
      <div className="tm-yn">{own ? <p className="muted">Hina answers this one, nobody answers their own.</p> : (
        <div className="row g8"><Btn onClick={() => app.open(<NoSheet r={r} api={api} />)}>No</Btn><Btn kind="ink" grow onClick={() => answer(api, app, r, true)}>{yes(a)}</Btn></div>
      )}</div>
    </article>
  );
}
function NoSheet({ r, api }) {
  const app = useApp(); const a = askOf(r); const n = first(r.who);
  const [why, set] = useState('');
  const quick = a.type === 'fix' ? ['Nobody saw you then', 'Please ask the same day'] : a.kind === 'Sick' ? ['Please send a note from the doctor', 'Please call me first'] : ['Too many are away then', 'Busy days, pick other ones'];
  return (
    <Sheet title={`Say no to ${n}`} sub={a.type === 'fix' ? `Fix ${dayName(a.d, a.m)}` : `Leave, ${spell(a)}`} foot={<Btn kind="ink" full disabled={!why} onClick={() => { app.close(); answer(api, app, r, false, why); }}>{why ? `Say no, ${n} sees why` : 'Say why first'}</Btn>}>
      <Field label={`What ${n} reads`} value={why} onChange={set} area={2} placeholder="One short sentence" />
      <div className="row wrap g8">{quick.map((q) => <Chip key={q} sm onClick={() => set(q)}>{q}</Chip>)}</div>
    </Sheet>
  );
}

const Answered = ({ list, names }) => list.map((x) => (
  <Row key={x.id} wrap lead={names ? <Avatar name={person(x.who).name} /> : <span className={`tm-ans ${x.ok ? 'ok' : ''}`}>{x.ok ? <Check size={18} strokeWidth={3} /> : <X size={18} strokeWidth={3} />}</span>}
    title={names ? `${first(x.who)}: ${x.t[0].toLowerCase()}${x.t.slice(1)}` : x.t} sub={`${x.s}. ${x.by}, ${x.at}`} trail={names ? <Tag tone={x.ok ? '' : 'stop'}>{x.ok ? 'Yes' : 'No'}</Tag> : null} to={names ? 'attendance-grid' : undefined} p={{ who: x.who, m: x.old ? 'nov' : 'dec' }} chev={false} />
));

export function Requests({ add, d }) {
  const app = useApp(); const api = useTeam(); const boss = isBoss(app);
  useEffect(() => { if (add) app.open(add === 'fix' ? (boss ? <WhoseDay api={api} /> : <FixSheet api={api} d={d} />) : <LeaveSheet api={api} />); }, []);
  return boss ? <Desk api={api} /> : <Mine api={api} />;
}
function Desk({ api }) {
  const app = useApp(); const { s, t } = api;
  const list = [...s.requests].sort((a, b) => (a.at === 'now') - (b.at === 'now') || parseInt(b.at, 10) - parseInt(a.at, 10));
  return (
    <Screen head="team" actions={<IconBtn icon={Plus} label="Write down leave" onClick={() => app.open(<LeaveSheet api={api} />)} />}>
      {list.length ? <><p className="tm-lead"><b>{count(list.length, 'question')} to answer.</b> The oldest comes first.</p><div className="w3 tm-asks">{list.map((r) => <Ask key={r.id} r={r} api={api} />)}</div></>
        : <div className="card tm-none"><Check size={30} strokeWidth={2.6} className="c-go" /><h2>Everybody has an answer.</h2><p className="muted">New questions show up here and as a number on the Requests tab.</p></div>}
      <div className="w2"><Card title="Answered" pad={false}><Answered list={t.done.filter((x) => !x.old)} names /></Card>
        <Card title="Away next" pad={false}><AwayNext t={t} reqs={s.requests} /></Card></div>
    </Screen>
  );
}
/** Who will be missing, so nobody has to open a calendar. */
function AwayNext({ t, reqs }) {
  const rows = [];
  const keys = Object.entries(t.days).filter(([k, v]) => v.k === 'V' && k.includes('-dec-') && +k.split('-')[2] > 16);
  [...new Set(keys.map(([k]) => k.split('-')[0]))].forEach((id) => { const ds = keys.filter(([k]) => k.startsWith(`${id}-`)).map(([k]) => +k.split('-')[2]).sort((a, b) => a - b); rows.push([ds[0], person(id).name, ds.length > 1 ? `${ds[0]} to ${ds[ds.length - 1]} December` : dayName(ds[0]), 'Approved']); });
  reqs.filter((r) => askOf(r).type === 'leave' && (askOf(r).from > 16 || askOf(r).m !== 'dec')).forEach((r) => rows.push([askOf(r).from, person(r.who).name, spell(askOf(r)), 'Not answered yet']));
  rows.push([17, 'Rabia L.', 'Thursday 17 December', 'Back at work']);
  rows.push([25, 'Everybody', 'Friday 25 December', 'Quaid Day']);
  return rows.sort((a, b) => a[0] - b[0]).map(([d, n, w, s]) => <Row key={n + d} still title={n} sub={w} val={<span className="t-sm muted">{s}</span>} />);
}

/* -------------------------------------------------------- the person who asks */
function Mine({ api }) {
  const app = useApp(); const { s, t } = api; const id = app.me.id;
  const left = leftNow(t, id); const mine = s.requests.filter((r) => r.who === id); const done = t.done.filter((x) => x.who === id);
  const r = monthOf(t, id);
  return (
    <Screen title="Leave and fixes" sub={`${app.me.who}, ${person(id).role}`} foot={<div className="row g8 tm-two"><Btn grow onClick={() => app.open(<FixSheet api={api} />)}>Fix a day</Btn><Btn kind="go" grow onClick={() => app.open(<LeaveSheet api={api} />)}>Ask for leave</Btn></div>}>
      <div className="w2">
        <div className="stack">
          <section className="card p16"><p className="tm-left"><span className="hero">{left}</span><span><b>paid days left</b><span className="muted">of {YEAR_LEAVE} this year. What you do not use ends on 31 December.</span></span></p>
            <div className="tm-blk" aria-hidden="true">{Array.from({ length: YEAR_LEAVE }, (_, i) => <i key={i} className={i < left ? 'on' : ''} />)}</div></section>
          {mine.map((q) => { const a = askOf(q); return (
            <Note key={q.id} tone="wait" action={<Btn size="sm" onClick={() => { const back = api.undo(); app.store.set((x) => ({ requests: x.requests.filter((y) => y.id !== q.id) })); app.toast('Taken back', { undo: back }); }}>Take it back</Btn>}><b>{a.type === 'fix' ? `Fix ${dayName(a.d, a.m)}` : `Leave, ${spell(a)}`} waits for Kamran.</b> Asked {ago(q.at)}: {a.why.toLowerCase()}.</Note>
          ); })}
          <Card title="Answered" pad={false}>{done.length ? <Answered list={done} /> : <p className="muted" style={{ padding: '2px 16px 16px' }}>You have not asked for anything this year.</p>}</Card>
        </div>
        <Card className="tm-mon" title="Your December" sub={r.L ? `Late ${r.L} times, ${dur(r.work)} worked` : `Never late, ${dur(r.work)} worked`}>
          <MonthGrid onPick={(d) => (d <= 16 ? app.go('person-day', { d }) : app.open(<LeaveSheet api={api} from={d} />))} cell={(d) => { const x = r.days[d - 1]; return x.k === 'L' ? <span className="tm-cl">{hm(x.in)}</span> : <Mark k={x.k} size={15} />; }} />
          <p className="t-sm muted mt8">Tap a day to see it. Tap a day to come to ask for it.</p>
        </Card>
      </div>
    </Screen>
  );
}

const KINDS = [{ id: 'Paid', label: 'Paid' }, { id: 'Sick', label: 'Sick' }, { id: 'Not paid', label: 'Not paid' }, { id: 'Half day', label: 'Half day' }];
function LeaveSheet({ api, from }) {
  const app = useApp(); const boss = isBoss(app); const { t } = api;
  const [who, setWho] = useState(app.role === 'owner' ? 'sana' : app.me.id);
  const [m, setM] = useState('dec'); const [kind, setKind] = useState('Paid');
  const [a, setA] = useState(from || null); const [b, setB] = useState(from || null); const [why, setWhy] = useState('');
  const own = who === app.me.id; const n = first(who); const mon = MON[m];
  const gone = (d) => own && kind !== 'Sick' && m === 'dec' && d < 16;
  const pick = (d) => {
    if (gone(d)) { app.toast('That day is over. Only sick leave can start earlier'); return; }
    if (freeDay(d, m) && (a == null || b !== a)) return;
    if (a == null || b !== a || d < a || kind === 'Half day') { setA(d); setB(d); } else setB(d);
  };
  const ask = { type: 'leave', kind, from: a, to: b, m, why: why || (kind === 'Sick' ? 'Unwell' : 'Private') };
  const days = a == null ? 0 : workDays(ask).length; const left = leftNow(t, who); const short = kind === 'Paid' && days > left;
  const save = () => {
    const back = api.undo(); app.close();
    const r = { id: `n${Date.now()}`, who, kind: 'Leave', text: `${spell(ask)}, ${ask.why.toLowerCase()}`, sub: `${kind} leave`, at: 'now', ask };
    if (!own) { answer(api, app, r, true); return; }
    app.store.set((x) => ({ requests: [...x.requests, r] }));
    app.toast(`Sent to ${boss ? 'Hina' : 'Kamran'}`, { undo: back });
  };
  const what = kind === 'Half day' ? 'half a day' : count(days, 'day');
  return (
    <Sheet title={own ? 'Ask for leave' : 'Write down leave'} sub={own ? `${left} paid days left` : `${n} has ${left} paid days left`} foot={<Btn kind="go" full disabled={!days || short} onClick={save}>{!days ? 'Pick the days' : short ? `Only ${left} paid days are left` : own ? `Ask for ${what}` : `Give ${n} ${what}`}</Btn>}>
      {boss && <div className="side">{(app.role === 'hr' ? [person(app.me.id), ...staff.filter((p) => p.id !== app.me.id && p.role !== 'Admin')] : staff).map((p) => <Chip key={p.id} on={p.id === who} onClick={() => setWho(p.id)}>{p.id === app.me.id ? 'For me' : first(p.id)}</Chip>)}</div>}
      <Seg items={KINDS} value={kind} onChange={(k) => { setKind(k); if (k === 'Half day') setB(a); }} />
      <div><div className="row between"><b className="b8 t-lg">{mon.name}</b><button type="button" className="lk" onClick={() => { setM(m === 'dec' ? 'jan' : 'dec'); setA(null); setB(null); }}>{m === 'dec' ? 'January' : 'Back to December'}</button></div>
        <div className="tm-pickm"><MonthGrid month={`${mon.name} 2026`} first={mon.first} days={mon.days} today={m === 'dec' ? 16 : 0} onPick={pick}
          cell={(d) => { const f = freeDay(d, m); return <i className={`${f || gone(d) ? 'free' : ''} ${a != null && d >= a && d <= b ? 'in' : ''} ${d === a ? 'a' : ''} ${d === b ? 'b' : ''}`}>{f && f !== 'Sunday' ? 'free' : ''}</i>; }} /></div></div>
      <p>{a == null ? <span className="muted">Tap the first day, then the last one.</span> : <><b>{kind === 'Half day' ? `Half of ${dayName(a, m)}` : `${count(days, 'day')}, ${spell(ask)}.`}</b> {kind === 'Paid' ? `${Math.max(0, left - days)} left after that.` : kind === 'Sick' ? 'It takes no paid days.' : kind === 'Half day' ? 'Half a day of pay is taken off.' : 'These days are not paid.'}{range(ask).length > days && ' Free days do not count.'}</>}</p>
      <Field label="Why" value={why} onChange={setWhy} placeholder={kind === 'Sick' ? 'Unwell' : 'Family wedding'} />
    </Sheet>
  );
}

function FixSheet({ api, d: d0 }) {
  const app = useApp(); const { t } = api; const id = app.me.id; const boss = isBoss(app);
  const days = monthOf(t, id).days.filter((x) => x.d <= 16 && x.k !== 'O');
  const [d, setD] = useState(d0 && d0 !== 16 ? d0 : days.filter((x) => x.auto || x.k === 'A').pop()?.d || 15);
  const x = dayOf(t, id, d); const [a, setA] = useState(x.in ?? x.sh.start ?? 600); const [b, setB] = useState(x.out ?? x.sh.end ?? 1080); const [why, setWhy] = useState('');
  const to = (n) => { const y = dayOf(t, id, n); setD(n); setA(y.in ?? y.sh.start ?? 600); setB(y.out ?? y.sh.end ?? 1080); };
  const ca = a !== x.in; const cb = !x.today && b !== x.out; const changed = ca || cb;
  const send = () => {
    const back = api.undo(); const ask = { type: 'fix', d, m: 'dec', in: ca ? a : undefined, out: cb ? b : undefined, why };
    app.store.set((y) => ({ requests: [...y.requests, { id: `n${Date.now()}`, who: id, kind: 'Fix a day', text: `${dayName(d)}: ${why.toLowerCase()}`, sub: `${hm(a)} to ${hm(b)}`, at: 'now', ask }] }));
    app.close(); app.toast(`Sent to ${boss ? 'Hina' : 'Kamran'}`, { undo: back });
  };
  return (
    <Sheet title="Fix a day" sub="For when the phone was empty or you forgot" foot={<Btn kind="go" full disabled={!changed || !why || b <= a} onClick={send}>{!changed ? 'Set the right times' : b <= a ? 'Left must be after came' : !why ? 'Say why' : `Ask for ${hm(a)} to ${x.today ? 'now' : hm(b)}`}</Btn>}>
      <Strip on={d}>{days.map((y) => <button type="button" key={y.d} className="tm-d" aria-pressed={y.d === d} aria-label={`${dayName(y.d)}, ${WORD[y.k]}`} onClick={() => to(y.d)}><span>{wday(y.d).slice(0, 2)}</span><b>{y.d}</b><Mark k={y.k} size={13} /></button>)}</Strip>
      <p>On {wday(d)} the app has {x.in == null ? <b>no check-in from you</b> : <b>{hm(x.in)} to {x.out == null ? 'now' : hm(x.out)}</b>}. What is right?</p>
      <div className="grid2"><Clock label="Came" v={a} set={setA} />{x.today ? <div className="fld"><span>Left</span><span className="inp">Still here</span></div> : <Clock label="Left" v={b} set={setB} />}</div>
      <div className="col g8"><Field label="Why" value={why} onChange={setWhy} placeholder="Forgot to check out" /><div className="row wrap g8">{['Forgot to check out', 'Phone was empty'].map((q) => <Chip key={q} sm onClick={() => setWhy(q)}>{q}</Chip>)}</div></div>
    </Sheet>
  );
}
function WhoseDay({ api }) {
  const app = useApp();
  return (
    <Sheet title="Whose day is wrong?" sub="Then pick the day and set the right times" flush>
      {app.role === 'hr' && <Row title="Your own day" sub="Hina answers it" onClick={() => app.open(<FixSheet api={api} />)} />}
      {staff.filter((p) => p.id !== app.me.id).map((p) => <Row key={p.id} lead={<Avatar name={p.name} size="s" />} title={p.name} sub={p.role} onClick={() => { app.close(); app.go('person-day', { id: p.id, d: 15 }); }} />)}
    </Sheet>
  );
}
