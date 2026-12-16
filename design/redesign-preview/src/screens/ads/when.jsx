/* Which days? One list and one calendar, used by ads, results and the first
   page. A value is an id from WHEN, or "3-9" for your own days in December. */
import { useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { Btn, Chip, MonthGrid, Sheet, useApp } from '../../kit/index.jsx';
import './ads.css';

export const WHEN = [
  { id: 'today', label: 'Today', sub: 'Wed 16 Dec', r: [16, 16], was: 'yesterday' }, { id: 'yesterday', label: 'Yesterday', sub: 'Tue 15 Dec', r: [15, 15], was: 'Monday' },
  { id: 'week', label: 'This week', sub: '14 to 16 Dec', r: [14, 16], was: 'last week' }, { id: 'lastweek', label: 'Last week', sub: '7 to 13 Dec', r: [7, 13], was: 'the week before' },
  { id: 'month', label: 'This month', sub: '1 to 16 Dec', r: [1, 16], was: 'November' }, { id: 'last', label: 'Last month', sub: 'November', was: 'October' },
  { id: 'd90', label: 'Last 90 days', sub: '18 Sep to 16 Dec', was: 'the 90 days before' },
];
const span = (a, b) => (a === b ? `${a} December` : `${a} to ${b} December`);
/** Everything about a value: label, sub, r = [first, last] day of December or nothing. */
export const when = (v) => WHEN.find((x) => x.id === v) || (() => { const [a, b] = v.split('-').map(Number); return { id: 'own', label: span(a, b), sub: `${b - a + 1} ${a === b ? 'day' : 'days'}`, r: [a, b], was: 'the days before' }; })();
/** Adds up a list that holds one figure for each day since 1 December. */
export const sumDays = (list, [a, b]) => list.slice(a - 1, b).reduce((x, y) => x + y, 0);

/** Tap the first day, then the last. Days that have not happened are not there. */
export function Days({ v, set }) {
  const [a, b] = v || []; const pick = (d) => set(a && !b && d >= a ? [a, d] : [d]);
  return <div className="stack g8"><MonthGrid days={16} value={b ? undefined : a} onPick={pick} cell={(d) => (b && d >= a && d <= b ? <i className="wh-in" /> : null)} /><p className="t-sm muted">{!a ? 'Tap the first day.' : !b ? 'Now tap the last day.' : `${span(a, b)}. Tap again to start over.`}</p></div>;
}
/** The choice itself, as chips. `own` holds the days while they are being picked. */
export function WhenChips({ v, set, own, setOwn, only }) {
  const list = only ? WHEN.filter((x) => only.includes(x.id)) : WHEN;
  return <div className="stack g8"><div className="row g8 wrap">{list.map((x) => <Chip key={x.id} on={v === x.id} onClick={() => set(x.id)}>{x.label}</Chip>)}<Chip on={v === 'own'} icon={CalendarDays} onClick={() => set('own')}>My own days</Chip></div>{v === 'own' && <Days v={own} set={setOwn} />}</div>;
}
export const ownOf = (v) => (WHEN.some((x) => x.id === v) ? null : v.split('-').map(Number));
export function WhenSheet({ value, onPick, only, title = 'Which days?', children }) {
  const app = useApp(); const [own, setOwn] = useState(ownOf(value)); const [open, setOpen] = useState(!!ownOf(value)); const ok = own?.[1];
  const list = only ? WHEN.filter((x) => only.includes(x.id)) : WHEN; const done = (x) => { onPick(x); app.close(); };
  return (
    <Sheet title={title} flush foot={open ? <Btn kind="ink" full disabled={!ok} onClick={() => done(own.join('-'))}>{ok ? `Show ${span(...own)}` : own ? 'Tap the last day' : 'Tap the first day'}</Btn> : null}>
      {!open && list.map((x) => <button type="button" key={x.id} className="li li-sep" aria-selected={x.id === value} onClick={() => done(x.id)}><span className="grow"><span className="li-t">{x.label}</span><span className="li-s" style={{ display: 'block' }}>{x.sub}</span></span></button>)}
      <button type="button" className="li li-sep" aria-expanded={open} onClick={() => setOpen(!open)}><span className="grow"><span className="li-t">{open ? 'Back to the list' : 'My own days'}</span>{!open && <span className="li-s" style={{ display: 'block' }}>From and to</span>}</span>{!open && <CalendarDays size={20} />}</button>
      {open && <div className="p16"><Days v={own} set={setOwn} /></div>}{!open && children}
    </Sheet>
  );
}
/** A chip that shows its value and opens the list. */
export function When({ value, onChange, only, tiny }) {
  const app = useApp(); const x = when(value);
  return <button type="button" className="chip" aria-haspopup="dialog" onClick={() => app.open(<WhenSheet value={value} onPick={onChange} only={only} />)}>{!tiny && <CalendarDays size={18} />}{tiny ? x.label.replace('December', 'Dec') : x.label}{!tiny && <span className="muted" style={{ fontWeight: 500 }}>{x.sub}</span>}<ChevronDown size={17} /></button>;
}
