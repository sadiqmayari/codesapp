/* The month twice: as marks (who was when), and as numbers (who needs a talk). */
import { useEffect, useState } from 'react';
import { CalendarDays, Download } from 'lucide-react';
import { Avatar, Btn, Card, IconBtn, Link, MonthGrid, Pick, Screen, Sheet, Tag, useApp } from '../../kit/index.jsx';
import { person } from '../../data/shop.js';
import { Legend, Mark } from './bits.jsx';
import { MON, WORD, andList, askOf, count, dayName, dur, first, hm, monthOf, monthTeam, shiftOf, useTeam, wday } from './data.js';

const MONTHS = [{ id: 'dec', label: 'December', sub: '1 to 16, still running' }, { id: 'nov', label: 'November', sub: 'Goes into the pay that waits' }];
const num = (n) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? n;
/** A person's month in three words or less. */
const short = (r) => [r.A && `${count(r.A, 'day')} missed`, r.L && `${r.L} late`, r.V && `${r.V} on leave`, r.H && `${r.H} half`].filter(Boolean).join(', ') || 'never late';
const toneOf = (r) => (r.A ? 'stop' : r.L >= 3 ? 'wait' : '');

/* ---------------------------------------------------------- the whole month */
export function AttendanceGrid({ m: m0 = 'dec', who }) {
  const app = useApp();
  const { t } = useTeam();
  const [m, setM] = useState(m0);
  const mon = MON[m]; const rows = monthTeam(t, m);
  const late = rows.reduce((a, r) => a + r.L, 0); const gone = rows.reduce((a, r) => a + r.A, 0);
  const worst = [...rows].sort((a, b) => b.L - a.L).slice(0, 2); const theirs = worst[0].L + worst[1].L;
  const show = (id) => app.open(<MonthSheet id={id} m={m} t={t} />);
  useEffect(() => { if (who && rows.some((r) => r.id === who)) show(who); }, []);
  const days = Array.from({ length: mon.days }, (_, i) => i + 1);
  const head = (
    <div className="tm-mh">
      <h2>{late} late days, {gone} missed.</h2>
      <p>{andList(worst.map((r) => first(r.id)))} {theirs === late ? 'make all of the late ones.' : `make ${theirs} of the ${late} late ones.`}</p>
    </div>
  );
  return (
    <Screen title="The month" sub={m === 'dec' ? '1 to 16 December' : 'November 2026'} actions={<><Pick label="Month" value={m} options={MONTHS} onChange={setM} sm /><IconBtn icon={Download} label="Save as a file" onClick={() => app.toast(`${mon.name} saved as a CSV file`)} /></>}>
      {head}
      {app.wide ? (
        <section className="card">
          <div className="scroll-x tm-gridw">
            <table className="tm-grid">
              <thead><tr><th>Person</th>{days.map((d) => <th key={d} className={`${mon.off.includes(d) ? 'off' : ''} ${d > mon.last ? 'far' : ''} ${m === 'dec' && d === 16 ? 'now' : ''}`}>{d > mon.last && d % 5 ? '' : <><span>{wday(d, m)[0]}</span>{d}</>}</th>)}<th className="sum">In short</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.id}>
                  <td><button type="button" className="row g8" onClick={() => show(r.id)}><Avatar name={person(r.id).name} size="xs" /><b className="b7">{person(r.id).name}</b></button></td>
                  {r.days.map((x) => <td key={x.d} className={`${x.k === 'O' ? 'off' : ''} ${x.d > mon.last ? 'far' : ''}`}>{x.d <= mon.last && 'PLAVH'.includes(x.k) ? <button type="button" className={`k${x.k}`} aria-label={`${first(r.id)}, ${dayName(x.d, m)}: ${WORD[x.k]}`} title={`${dayName(x.d, m)}: ${WORD[x.k]}${x.in != null ? `, ${hm(x.in)}` : ''}`} onClick={() => app.go('person-day', { id: r.id, d: x.d, m })}>{x.k === 'L' ? <span className="code">{hm(x.in)}</span> : <Mark k={x.k} size={16} />}</button> : <Mark k={x.k} />}</td>)}
                  <td className={`sum ${toneOf(r) ? `c-${toneOf(r)}` : 'muted'}`}>{short(r)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="row between wrap"><Legend /><Link icon={CalendarDays} to="attendance-summary">The same in numbers</Link></div>
        </section>
      ) : (
        <section className="card tm-rug">
          <div className="tm-rugh"><div>{days.map((d) => <span key={d}>{d === 1 || d % 5 === 0 ? d : ''}</span>)}</div></div>
          <div className="tm-rugb">
            <div className="tm-band" aria-hidden="true">{days.map((d) => <i key={d} className={mon.off.includes(d) ? 'off' : m === 'dec' && d === 16 ? 'now' : ''} />)}</div>
            {rows.map((r) => (
              <button type="button" key={r.id} className="tm-rugr" onClick={() => show(r.id)} aria-label={`${person(r.id).name}: ${short(r)}`}>
                <span className="row between"><b>{person(r.id).name}</b><span className={toneOf(r) ? `c-${toneOf(r)} b7` : 'muted'}>{short(r)}</span></span>
                <span className="tm-marks">{r.days.map((x) => <Mark key={x.d} k={x.k} size="100%" />)}</span>
              </button>
            ))}
          </div>
          <Legend />
        </section>
      )}
      {!app.wide && <Btn full to="attendance-summary">The same in numbers</Btn>}
    </Screen>
  );
}
function MonthSheet({ id, m, t }) {
  const app = useApp();
  const r = monthOf(t, id, m); const p = person(id); const mon = MON[m];
  return (
    <Sheet title={`${p.name}, ${mon.name}`} sub={`${p.role}, ${shiftOf(id).text}`} foot={<><Btn grow to="person" p={{ id }}>{first(id)}&rsquo;s page</Btn><Btn kind="ink" grow to="person-profile" p={{ id }}>How {first(id)} works</Btn></>}>
      <p>Came {r.came} of {r.planned} days, {short(r)}. {dur(r.work)} in all. Tap a day to see it.</p>
      <MonthGrid month={`${mon.name} 2026`} first={mon.first} days={mon.days} today={m === 'dec' ? 16 : 0} onPick={(d) => app.go('person-day', { id, d, m })}
        cell={(d) => { const x = r.days[d - 1]; return x.k === 'L' ? <span className="tm-cl">{hm(x.in)}</span> : <Mark k={x.k} size={15} />; }} />
    </Sheet>
  );
}

/* ---------------------------------------------------------- in numbers */
const talk = (r) => r.A > 0 || r.L >= 3;
function whyTalk(r, asked) {
  const n = first(r.id);
  if (r.A === 1 && asked) return 'Away today, asked for sick leave';
  if (r.A && r.L) return `${count(r.A, 'day')} missed and late ${r.L} times`;
  if (r.A) return `${count(r.A, 'day')} missed without a word`;
  if (r.L >= 3) return `Late ${r.L} times, ${dur(r.late)} together`;
  const t = [r.L && `late once, ${r.late} min`, r.V && `${count(r.V, 'day')} on leave`, r.H && 'one half day', r.extra && `${dur(r.extra)} extra`].filter(Boolean).join(', ') || `${n} was never late`;
  return t[0].toUpperCase() + t.slice(1);
}
/** Hours worked against hours planned. The line is the plan. */
const Hours = ({ r, top }) => <span className="tm-hrs" role="img" aria-label={`${dur(r.work)} of ${dur(r.due)} planned`}><i style={{ width: `${(Math.min(r.work, r.due) / top) * 100}%` }} />{r.work > r.due && <i className="more" style={{ width: `${((r.work - r.due) / top) * 100}%` }} />}<em style={{ left: `${(r.due / top) * 100}%` }} /></span>;
const h0 = (v) => `${Math.round(v / 60)} h`;

export function AttendanceSummary() {
  const app = useApp();
  const { t, s } = useTeam(); const sick = s.requests.filter((r) => askOf(r).kind === 'Sick').map((r) => r.who);
  const [m, setM] = useState('dec'); const [sort, setSort] = useState('talk');
  const rows = monthTeam(t, m).sort(sort === 'talk' ? (a, b) => b.trouble - a.trouble || b.late - a.late || b.extra - a.extra : sort === 'hours' ? (a, b) => b.work - a.work : (a, b) => a.id.localeCompare(b.id));
  const top = Math.max(...rows.map((r) => Math.max(r.work, r.due)));
  const worst = [...rows].sort((a, b) => b.L - a.L)[0];
  const list = (xs) => xs.map((r) => (
    <button type="button" key={r.id} className="li lead tm-sum" onClick={() => app.open(<MonthSheet id={r.id} m={m} t={t} />)}>
      <Avatar name={person(r.id).name} />
      <span className="grow"><span className="row between base"><b className="b7">{person(r.id).name}</b><span className="code" style={{ fontSize: 21 }}>{h0(r.work)}</span></span>
        <Hours r={r} top={top} /><span className={`t-sm ${toneOf(r) ? `c-${toneOf(r)} b6` : 'muted'}`}>{whyTalk(r, sick.includes(r.id))}</span></span>
    </button>
  ));
  const need = rows.filter(talk); const fine = rows.filter((r) => !talk(r));
  const T = [['Person', (r) => <span className="row g8"><Avatar name={person(r.id).name} size="xs" /><b className="b7">{person(r.id).name}</b>{shiftOf(r.id).flex && <Tag>Any time</Tag>}</span>], ['Days', (r) => r.planned + r.V, 1], ['Came', (r) => r.came, 1], ['Late', (r) => r.L, 1, 'wait'], ['Late together', (r) => (r.late ? dur(r.late) : 0), 1], ['Missed', (r) => r.A, 1, 'stop'], ['Leave', (r) => r.V, 1], ['Half', (r) => r.H, 1], ['No check-out', (r) => r.auto, 1], ['Hours', (r) => h0(r.work), 1], ['Extra', (r) => (r.extra ? dur(r.extra) : 0), 1], ['Came of planned', (r) => `${r.share}%`, 1]];
  return (
    <Screen title="Month in numbers" sub={m === 'dec' ? '1 to 16 December' : 'November 2026'} actions={<IconBtn icon={Download} label="Save as a file" onClick={() => app.toast(`${MON[m].name} saved as a CSV file`)} />}>
      <div className="side"><Pick label="Month" value={m} options={MONTHS} onChange={setM} icon={CalendarDays} /><Pick label="Order" value={sort} onChange={setSort} options={[{ id: 'talk', label: 'Needs a talk first' }, { id: 'hours', label: 'Most hours first' }, { id: 'name', label: 'By name' }]} /></div>
      <div className="tm-mh"><h2>{first(worst.id)} was late {num(worst.L)} times in {worst.planned} days.</h2><p>{dur(worst.late)} together. Everybody else came late {rows.filter((r) => r.id !== worst.id && r.L > 3).length ? `${num([...rows].sort((a, b) => b.L - a.L)[1].L)} times or less` : 'less than that'}.</p>
        <div className="row g8 mt12"><Btn size="sm" to="team-thread" p={{ id: worst.id }}>Write to {first(worst.id)}</Btn><Btn size="sm" onClick={() => app.open(<MonthSheet id={worst.id} m={m} t={t} />)}>See the days</Btn></div></div>
      {app.wide ? (
        <section className="card scroll-x"><table className="tbl tm-tbl"><thead><tr>{T.map(([l, , r]) => <th key={l} className={r ? 'r' : ''}>{l}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id} className="tap" onClick={() => app.open(<MonthSheet id={r.id} m={m} t={t} />)}>{T.map(([l, f, right, tone]) => { const v = f(r); return <td key={l} className={`${right ? 'r num' : ''} ${v === 0 ? 'zero' : tone && v ? `c-${tone} b7` : ''}`}>{v === 0 ? '·' : v}</td>; })}</tr>)}</tbody></table></section>
      ) : sort === 'talk' ? (
        <>
          {need.length > 0 && <Card title="Worth a talk" pad={false}>{list(need)}</Card>}
          <Card title="All good" pad={false}>{list(fine)}</Card>
          <p className="t-sm muted c">The bar shows hours worked, the line is the plan. Blue is extra time.</p>
        </>
      ) : <Card pad={false}>{list(rows)}</Card>}
    </Screen>
  );
}
