/* Contests and targets. A contest is a place, a gap and a prize. */
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Avatar, Btn, Card, Choose, Chips, Field, Link, Meter, Money, Options, Row, Screen, Seg, Sheet, Stepper, Tag, Wizard, fmt, useApp, useShop } from '../../kit/index.jsx';
import { person } from '../../data/shop.js';
import { Ladder } from './board.jsx';
import { FLOOR, FLOW, METRIC, SALES, STORE, WEEK, cx, first } from './data.js';

const DAYS_LEFT = 15;
function Contest({ title, prize, left, rows, children, who }) {
  return (
    <section className="card pe-cont">
      <div className="pe-ch"><span className="grow"><small>{who}</small><h2>{title}</h2></span><span className="pe-left"><b className="code">{left}</b>days left</span></div>
      <div className="pe-prize">{prize.map(([n, t]) => <span key={n}><i>{n}</i>{t}</span>)}</div>
      {rows}{children}
    </section>
  );
}
function TargetSheet({ p, v, set }) {
  const app = useApp(); const [n, setN] = useState(v); const made = p.orders;
  return (
    <Sheet title={`Target for ${first(p.id)}`} sub="Orders in December" foot={<Btn kind="go" full onClick={() => { set(n); app.close(); app.toast(`${first(p.id)} now has a target of ${n}`, { undo: () => set(v) }); }}>Set {n} orders</Btn>}>
      <div className="stack"><div className="row between"><b>Orders</b><Stepper v={n} set={setN} min={made} max={600} /></div><div className="side">{[220, 260, 300, 340].filter((x) => x > made).map((x) => <button type="button" key={x} className="chip" aria-pressed={x === n} onClick={() => setN(x)}>{x}</button>)}</div>
        <p className="muted">{made} are done. That leaves {n - made} in {DAYS_LEFT} days, {Math.ceil((n - made) / DAYS_LEFT)} a day. {first(p.id)} makes {Math.round(made / 14)} on a working day.</p></div>
    </Sheet>
  );
}
export function Contests() {
  const app = useApp(); const agent = app.role === 'agent'; const packer = app.role === 'packer'; const hr = app.role === 'hr';
  const mine = useShop((s) => s.contest); const [goal, setGoal] = useState(() => Object.fromEntries(SALES.map((p) => [p.id, FLOW[p.id].goal])));
  const open = (id) => app.go('person-profile', { id }); const can = app.role === 'owner' || hr;
  const a = !packer && !hr && (
    <Contest key="a" who="Sales, until 31 December" title="Most kept sales" left={DAYS_LEFT} prize={[['1', 'A day off and Rs 10,000'], ['2', 'Rs 4,000']]}
      rows={<Ladder small rows={SALES.map((p) => ({ id: p.id, v: p.net }))} unit="Rs " me={agent ? 'sana' : null} onPick={open} show={(r) => <Money v={r.v} size={22} />} />} />
  );
  const b = !agent && (
    <Contest key="b" who="Packers, until 31 December" title="Fewest packing mistakes" left={DAYS_LEFT} prize={[['1', 'Rs 3,000']]}
      rows={<Ladder small rows={['usman', 'shazia', 'tariq'].map((id) => ({ id, v: FLOOR[id].bad }))} word="more" me={packer ? 'usman' : null} onPick={open} show={(r) => <span className="code" style={{ fontSize: 26 }}>{r.v}</span>} sub={(r) => `${FLOOR[r.id].n} parcels packed`} />}>
      <p className="pe-foot">Counts for everybody who packs 400 parcels or more.</p></Contest>
  );
  const c = mine && <Contest key="c" who={`${mine.store ? 'Packers' : 'Sales'}, ${mine.when}`} title={mine.title} left={mine.left} prize={mine.prize.map((t, i) => [String(i + 1), t])}><p className="pe-foot">Starts on {mine.start}. Everybody gets a message then. <Link onClick={() => { app.store.set({ contest: null }); app.toast('The contest is gone'); }}>Take it back</Link></p></Contest>;
  const targets = !packer && !hr && (
    <Card title={agent ? 'Your target' : 'Targets in December'} sub={agent ? null : 'Orders created. Tap a name to change it'} pad={false}>
      {SALES.filter((p) => !agent || p.id === 'sana').map((p) => { const g = goal[p.id]; const need = Math.ceil((g - p.orders) / DAYS_LEFT); const can2 = Math.round(p.orders / 14); const ok = need <= can2; const T = agent ? 'div' : 'button'; return (
        <T key={p.id} type={agent ? undefined : 'button'} className="pe-tg" onClick={agent ? undefined : () => app.open(<TargetSheet p={p} v={g} set={(n) => setGoal((o) => ({ ...o, [p.id]: n }))} />)}>
          <span className="row between"><span className="row g8"><Avatar name={p.name} size="s" /><b>{agent ? 'You' : p.name}</b></span><span className="code" style={{ fontSize: 22 }}>{p.orders} <small>of {g}</small></span></span>
          <span className="pe-mark"><Meter v={(p.orders / g) * 100} /><i style={{ left: '51.6%' }} /></span>
          <span className={cx('t-sm', ok ? 'muted' : 'c-wait')}>{p.st === 'leave' ? 'On leave today. ' : ''}Needs {need} a day, makes {can2}</span>
        </T>); })}
      <p className="pe-foot">The thin line is where 16 December should be.</p>
    </Card>
  );
  const old = (
    <Card title="Finished" pad={false}>{[['nida', 'Most carts won back', '16 to 30 November, 23 carts', 1], ['sana', 'Fastest first answer', 'November, 4 minutes', 1], ['usman', 'Most parcels packed', 'November, 1,050 parcels', 0]].filter((x) => (agent ? x[3] : packer || hr ? !x[3] : true)).map(([id, t, s]) => <Row key={t} lead={<Avatar name={person(id).name} />} title={`${first(id)} won: ${t.toLowerCase()}`} sub={s} to="person-profile" p={{ id }} wrap />)}</Card>
  );
  return (
    <Screen title="Contests" sub={hr ? 'In the warehouse' : 'And targets'} foot={can ? <Btn kind="go" full icon={Plus} to="contest-new">Start a contest</Btn> : null}>
      <div className={app.wide ? 'w2' : 'stack'}><div className="stack">{c}{a}{!a && b}</div><div className="stack">{a && b}{targets}{old}</div></div>
    </Screen>
  );
}

/* ------------------------------------------------------------- a new one */
const LONG = [{ id: 'week', label: 'Next week', when: 'Mon 21 to Sat 26 December', start: 'Monday, 21 December', left: 11, say: '21 to 26 Dec' }, { id: 'two', label: 'Two weeks', when: 'Mon 21 December to Sat 2 January', start: 'Monday, 21 December', left: 18, say: '21 Dec to 2 Jan' }, { id: 'jan', label: 'All of January', when: '1 to 31 January', start: 'Friday, 1 January', left: 46, say: '1 to 31 Jan' }];
const PRIZE = ['Rs 5,000', 'A day off', 'Dinner for two', 'Choose a product'];
export function ContestNew() {
  const app = useApp(); const [m, setM] = useState(null); const [team, setTeam] = useState('each'); const [long, setLong] = useState('week'); const [prize, setPrize] = useState(['Rs 5,000', '']); const [out, setOut] = useState([]);
  const x = METRIC.find((k) => k.id === m); const l = LONG.find((k) => k.id === long);
  const ppl = (x?.who === 'store' ? STORE.filter((p) => p.role === 'Packer') : SALES).filter((p) => !out.includes(p.id)); const all = x?.who === 'store' ? STORE.filter((p) => p.role === 'Packer') : SALES;
  const would = x ? Object.entries(WEEK[x.id]).filter(([id]) => !out.includes(id)).sort((a, b) => (x.low ? a[1] - b[1] : b[1] - a[1])) : []; const show = (v) => (x.u === 'rs' ? `Rs ${fmt(v)}` : `${v}${x.u || ''}`);
  const tie = would[1] && would[0][1] === would[1][1];
  const done = () => { app.store.set({ contest: { title: x.label, store: x.who === 'store', when: l.when.replace(/^Mon /, ''), start: l.start, left: l.left, prize: prize.filter(Boolean) } }); app.go('contests'); app.toast('The contest is ready. Everybody hears about it on the first day', { undo: () => app.store.set({ contest: null }) }); };
  return (
    <Wizard title="New contest" finish={`Start it, ${l.say}`} onFinish={done} steps={[
      { title: 'What counts', ok: !!m, why: 'Pick one', body: <><Options value={m} onChange={(v) => { setM(v); setOut([]); }} options={METRIC.filter((k) => app.role !== 'hr' || k.who === 'store')} /><p className="t-sm muted" style={{ padding: '0 4px' }}>Things that can be pushed up by bad orders, like orders created, are left out.</p></> },
      { title: 'Who and how long', ok: ppl.length > 1, why: 'Two people at least', body: <>
        <Card title="Who plays" sub="Tap to leave somebody out"><div className="row g8 wrap">{all.map((p) => { const off = out.includes(p.id); return <button type="button" key={p.id} className={cx('pe-who', off && 'off')} aria-pressed={!off} onClick={() => setOut(off ? out.filter((o) => o !== p.id) : [...out, p.id])}><Avatar name={p.name} size="s" />{first(p.id)}</button>; })}</div></Card>
        <Card title="How it is played"><Seg value={team} onChange={setTeam} items={[{ id: 'each', label: 'Against each other' }, { id: 'all', label: 'One goal together' }]} /><p className="muted mt12">{team === 'each' ? 'The best one wins.' : 'Everybody gets the prize when the team reaches the goal. CodesApp suggests a goal 8% above last week.'}</p></Card>
        <Card title="How long"><Options value={long} onChange={setLong} options={LONG.map((k) => ({ id: k.id, label: k.label, sub: k.when }))} /></Card></> },
      { title: 'What they win', ok: !!prize[0], why: 'Write a prize', body: <>
        <Card title="Prizes"><div className="stack"><Field label="First place" value={prize[0]} onChange={(v) => setPrize([v, prize[1]])} /><div className="side">{PRIZE.map((p) => <button type="button" key={p} className="chip" aria-pressed={prize[0] === p} onClick={() => setPrize([p, prize[1]])}>{p}</button>)}</div>{team === 'each' && <Field label="Second place, if you like" value={prize[1]} onChange={(v) => setPrize([prize[0], v])} />}</div></Card>
        {x && would.length > 0 && <Card ai title="If it had run last week"><p className="pe-say sm">{tie ? 'Two would share the first place.' : <><b>{first(would[0][0])}</b> would have won with {show(would[0][1])}.</>}</p><div className="pe-would">{would.map(([id, v], i) => <div key={id}><span className="pe-no">{i + 1}</span><b className="grow">{first(id)}</b><span className="code">{show(v)}</span></div>)}</div></Card>}</> },
    ]} />
  );
}
