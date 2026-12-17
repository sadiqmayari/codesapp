/* The rules, written the way you would say them. Every value in a sentence is a button. */
import { useState } from 'react';
import { LocateFixed, MapPin, Plus, Wifi, X } from 'lucide-react';
import { Avatar, Btn, Card, Field, IconBtn, Link, MapStamp, PickSheet, Row, SaveBar, Screen, Sheet, Slider, Toggle, useApp } from '../../kit/index.jsx';
import { staff } from '../../data/shop.js';
import { SetScreen } from '../setup/frame.jsx';
import { Axis, Clock, Lines } from './bits.jsx';
import { RELAXED, dur, hm, placeOf, shiftOf } from './data.js';

const START = {
  start: 570, end: 1110, grace: 15, before: 30, after: 150, close: 60, upto: 'last', closeOn: true, lock: 30, lockOn: true,
  late: 'minute', ot: 1.5, otMin: 30, day: 'work', leave: 14, off: [6], office: 100, store: 150, wifi: true, wifi2: true, places: [],
  holidays: [['Fri 25 December', 'Quaid Day'], ['Fri 5 February', 'Kashmir Day'], ['Tue 23 March', 'Pakistan Day']],
};
const min = (list) => list.map((v) => ({ id: v, label: v ? dur(v) : 'No time at all' }));
/* What each value can be. `say` is how it reads in the sentence. */
const CAN = {
  start: { t: 'When does work start?', clock: 'Start' }, end: { t: 'When does work end?', clock: 'End' },
  grace: { t: 'How much later is still on time?', list: min([0, 5, 10, 15, 20, 30]) },
  before: { t: 'How early can people check in?', list: min([15, 30, 60, 120]) },
  after: { t: 'Until when can they still check in?', list: min([60, 120, 150, 240]), sub: 'Counted from the start of their work' },
  close: { t: 'When does an open day close?', list: min([30, 60, 120, 180]), sub: 'Counted from the end of their work' },
  upto: { t: 'What does the day count until?', list: [{ id: 'last', label: 'the last thing done in the app', sub: 'Fair when somebody leaves early or stays longer' }, { id: 'end', label: 'the end of the shift', sub: 'The same for everybody' }] },
  lock: { t: 'When does CodesApp close?', list: min([15, 30, 60, 120]), sub: 'Counted from the end of their work' },
  late: { t: 'What does late time cost?', list: [{ id: 'minute', label: 'by the minute', sub: 'Nida: 1 h 48 late in November, Rs 1,900' }, { id: 'three', label: 'one day for every three times', sub: 'Nida: 4 times in November, one day, Rs 2,320' }, { id: 'none', label: 'never', sub: 'Late days are shown but cost nothing' }] },
  ot: { t: 'What does an extra hour pay?', list: [{ id: 1, label: 'the same' }, { id: 1.5, label: '1.5 times' }, { id: 2, label: 'double' }] },
  otMin: { t: 'From when does extra time count?', list: min([15, 30, 60]), sub: 'Shorter than this is not paid' },
  day: { t: 'What is one day of pay?', list: [{ id: 'work', label: 'its work days', sub: 'November: 25 days' }, { id: 'cal', label: '30 days', sub: 'The same every month' }] },
  leave: { t: 'Paid days off a year', list: [10, 12, 14, 18, 21].map((v) => ({ id: v, label: `${v} days` })) },
};
const textOf = (k, v) => (CAN[k].clock ? hm(v) : CAN[k].list.find((x) => x.id === v)?.label ?? v);

function ClockSheet({ k, v, set }) {
  const app = useApp(); const [x, setX] = useState(v);
  return <Sheet title={CAN[k].t} sub="For everybody without own times" foot={<Btn kind="ink" full onClick={() => { set(x); app.close(); }}>Set {hm(x)}</Btn>}><Clock label={CAN[k].clock} v={x} set={setX} step={15} /></Sheet>;
}
function PlaceSheet({ name, m, set, who }) {
  const app = useApp(); const [x, setX] = useState(m);
  return (
    <Sheet title={name} sub={`${who} people check in here`} foot={<Btn kind="ink" full onClick={() => { set(x); app.close(); }}>Set {x} m</Btn>}>
      <MapStamp h={170} r={12 + x * 0.22} />
      <Slider label="How close to the door" v={x} set={setX} min={50} max={200} step={10} fmt={(v) => `${v} m`} hint={x < 80 ? 'Phones are often wrong by 20 to 40 m indoors. This may refuse people who are there.' : x > 160 ? 'The tea shop across the street is inside this circle.' : 'Covers the building and the parking.'} />
      <Link onClick={() => app.note('Move the pin')}>Move the pin to where I am now</Link>
    </Sheet>
  );
}
function NewPlace({ add }) {
  const app = useApp(); const [n, setN] = useState(''); const [x, setX] = useState(100); const [here, setHere] = useState(false);
  return (
    <Sheet title="Add a place" sub="People can check in there too" foot={<Btn kind="ink" full disabled={!n.trim() || !here} onClick={() => { add({ t: n.trim(), m: x }); app.close(); app.toast(`${n.trim()} is added. Save the rules to use it`); }}>{!n.trim() ? 'Give it a name' : !here ? 'Set where it is' : `Add ${n.trim()}`}</Btn>}>
      <Field label="Name" value={n} onChange={setN} placeholder="Shop in Liberty Market" />
      {here ? <div className="stack g8"><MapStamp h={150} r={12 + x * 0.22} /><p className="row g6" style={{ fontSize: 15 }}><MapPin size={17} className="c-go" />Where you stand now, exact to 12 m</p></div> : <button type="button" className="drop" onClick={() => setHere(true)}><LocateFixed size={26} /><b>Use where I am now</b><span className="t-sm muted">Stand at the door when you tap</span></button>}
      <Slider label="How close to the door" v={x} set={setX} min={50} max={300} step={10} fmt={(v) => `${v} m`} />
    </Sheet>
  );
}
function HolidaySheet({ add }) {
  const app = useApp(); const [n, setN] = useState(''); const [d, setD] = useState('');
  return <Sheet title="Add a holiday" sub="Nobody is marked as missing on that day" foot={<Btn kind="ink" full disabled={!n || !d} onClick={() => { add([d, n]); app.close(); }}>{n && d ? `Add ${n}` : 'Type the day and the name'}</Btn>}><Field label="Day" value={d} onChange={setD} placeholder="Sat 1 May" /><Field label="Name" value={n} onChange={setN} placeholder="Labour Day" /></Sheet>;
}

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
export function TeamRules() {
  const app = useApp();
  const [saved, setSaved] = useState(START); const [v, setV] = useState(START);
  const set = (x) => setV((o) => ({ ...o, ...x })); const dirty = JSON.stringify(v) !== JSON.stringify(saved);
  /* a value inside a sentence */
  const V = (k, dot = '') => <span className="nw"><button type="button" className={`inl tm-val ${v[k] !== saved[k] ? 'new' : ''}`} onClick={() => app.open(CAN[k].clock ? <ClockSheet k={k} v={v[k]} set={(x) => set({ [k]: x })} /> : <PickSheet title={CAN[k].t} sub={CAN[k].sub} value={v[k]} options={CAN[k].list} onPick={(x) => { set({ [k]: x }); app.close(); }} />)}>{textOf(k, v[k])}</button>{dot}</span>;
  const at = (a) => `${Math.max(0, Math.min(100, ((a - 480) / 780) * 100))}%`; const w = (a, b) => ({ left: at(a), width: `${((b - a) / 780) * 100}%` });
  const n = (place) => staff.filter((p) => placeOf(p.id) === place).length;
  const own = [...staff].filter((p) => shiftOf(p.id).flex || RELAXED.includes(p.id) || shiftOf(p.id).text !== '9:30 to 18:30');
  const store = own.filter((p) => shiftOf(p.id).text === '9:00 to 18:00'); const special = own.filter((p) => !store.includes(p));
  const Page = app.role === 'owner' ? SetScreen : Screen; const two = app.wide && app.role !== 'owner';
  const day = (
      <Card title="The day">
        <p className="tm-say2">Work starts at {V('start')} and ends at {V('end', '.')} Up to {V('grace')} later still counts as on time.</p>
        <div className="tm-rule" role="img" aria-label={`Check in from ${hm(v.start - v.before)} to ${hm(v.start + v.after)}, on time until ${hm(v.start + v.grace)}`}>
          <Axis /><div className="tm-ruleb"><Lines /><i className="win" style={w(v.start - v.before, v.start + v.after)} /><i className="job" style={w(v.start, v.end)} /><i className="ok" style={w(v.start, v.start + v.grace)} /></div>
          <div className="tm-leg"><span><i className="k win" />Check-in is open</span><span><i className="k ok" />Still on time</span><span><i className="k plan" />Work</span></div>
        </div>
        <p className="tm-say2">Check-in opens {V('before')} before and stays open until {V('after')} after the start.</p>
        <p className="t-sm muted mt8">Later than that, only you can add somebody. A shift that ends after midnight belongs to the day it began.</p>
      </Card>
  );
  const apart = (
      <Card className="tm-ch" title="Own times" sub="These people do not follow the day above" pad={false} link={<Link to="people">People</Link>}>
        {special.map((p) => { const s = shiftOf(p.id); return <Row key={p.id} lead={<Avatar name={p.name} size="s" />} title={p.name} sub={s.flex ? 'Any time, 8 hours a day. Never late' : RELAXED.includes(p.id) ? `${s.text}, may come late` : s.text} to="person" p={{ id: p.id }} />; })}
        <Row wrap title={`${store.length} people from 9:00 to 18:00`} sub={store.map((p) => p.name.split(' ')[0]).join(', ')} to="people" />
        <p className="t-sm muted tm-tail">Hina is the owner and does not check in.</p>
      </Card>
  );
  const where = (
      <Card className="tm-ch" title="Where people check in" sub="The place or the WiFi, one of them is enough" pad={false}>
        <div className="grid2 tm-places">{[['Main office', 'office'], ['Warehouse', 'store']].map(([t, k]) => <button type="button" key={k} onClick={() => app.open(<PlaceSheet name={t} m={v[k]} who={n(t)} set={(x) => set({ [k]: x })} />)}><MapStamp h={96} r={12 + v[k] * 0.22} /><span><b>{t}</b><span className="muted t-sm">within {v[k]} m, {n(t)} people</span></span></button>)}
          {v.places.map((x) => <button type="button" key={x.t} onClick={() => app.open(<PlaceSheet name={x.t} m={x.m} who="All" set={(m) => set({ places: v.places.map((y) => (y.t === x.t ? { ...y, m } : y)) })} />)}><MapStamp h={96} r={12 + x.m * 0.22} /><span><b>{x.t}</b><span className="muted t-sm">within {x.m} m, everybody</span></span></button>)}</div>
        <Toggle lead={<Wifi size={22} />} title="Office WiFi" sub="Meher-Office, the one you are on now" on={v.wifi} set={(x) => set({ wifi: x })} />
        <Toggle lead={<Wifi size={22} />} title="Warehouse WiFi" sub="Meher-Store" on={v.wifi2} set={(x) => set({ wifi2: x })} />
        <div className="li"><span className="grow t-sm muted">A refused check-in shows up on Today with the distance.</span><Btn size="sm" icon={Plus} onClick={() => app.open(<NewPlace add={(x) => set({ places: [...v.places, x] })} />)}>Place</Btn></div>
      </Card>
  );
  const after = (
      <Card title="After work" pad={false}>
        <Toggle title="Close the day when somebody forgets" on={v.closeOn} set={(x) => set({ closeOn: x })} />
        {v.closeOn && <p className="tm-say2 in">It closes {V('close')} after the end and counts until {V('upto', '.')}</p>}
        {v.closeOn && <p className="t-sm muted tm-tail">The day gets a mark, so you can see it and fix it.</p>}
        <Toggle title="Close CodesApp after work" on={v.lockOn} set={(x) => set({ lockOn: x })} />
        {v.lockOn && <p className="tm-say2 in">It closes {V('lock')} after the end and opens before the next shift.</p>}
        {v.lockOn && <p className="t-sm muted tm-tail">Never on days off, and never for the owner, admins and HR. People get a warning 10 minutes before.</p>}
      </Card>
  );
  const pay = (
      <Card title="Pay">
        <p className="tm-say2">Late time is taken off {V('late', '.')} An extra hour pays {V('ot', ',')} when it is longer than {V('otMin', '.')} One day of pay is the month divided by {V('day', '.')}</p>
        <p className="t-sm muted mt8">People who may come late or have no fixed start never lose pay for it. December changes, November stays as it is.</p>
      </Card>
  );
  const free = (
      <Card title="Days off" pad={false}>
        <div className="tm-off"><span className="t-sm b6 muted">Free every week</span><div>{DAYS.map((d, i) => <button type="button" key={d} aria-pressed={v.off.includes(i)} onClick={() => set({ off: v.off.includes(i) ? v.off.filter((x) => x !== i) : [...v.off, i].sort() })}>{d}</button>)}</div></div>
        {v.holidays.map((h) => <div className="li" key={h[0]}><span className="grow"><span className="li-t">{h[1]}</span><span className="li-s" style={{ display: 'block' }}>{h[0]}</span></span><IconBtn icon={X} label={`Remove ${h[1]}`} size={20} onClick={() => set({ holidays: v.holidays.filter((x) => x !== h) })} /></div>)}
        <div className="li"><Btn size="sm" icon={Plus} onClick={() => app.open(<HolidaySheet add={(h) => set({ holidays: [...v.holidays, h] })} />)}>Holiday</Btn></div>
        <p className="tm-say2 in">Everybody gets {V('leave')} of paid leave a year.</p>
        <p className="t-sm muted tm-tail">What is left ends on 31 December.</p>
      </Card>
  );
  return (
    <Page title="Attendance and pay" sub="Rules for 15 people" foot={dirty ? <SaveBar dirty onDrop={() => setV(saved)} onSave={() => setSaved(v)} /> : null}>
      {two ? <div className="w2"><div className="stack">{day}{after}{pay}</div><div className="stack">{where}{apart}{free}</div></div> : <>{day}{apart}{where}{after}{pay}{free}</>}
    </Page>
  );
}
