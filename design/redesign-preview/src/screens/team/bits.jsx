/* Small drawings and controls every page of this area shares. */
import { useEffect, useRef } from 'react';
import { Minus, Plus } from 'lucide-react';
import { MapStamp } from '../../kit/index.jsx';
import { NOW, WORD, hm } from './data.js';

const A = 480; const B = 1260; /* the picture of a day runs from 8:00 to 21:00 */
const at = (v) => Math.max(0, Math.min(100, ((v - A) / (B - A)) * 100));
const span = (a, b) => ({ left: `${at(a)}%`, width: `${Math.max(0, at(b) - at(a))}%` });

/** The plan as an outline, the real time as a filled bar, the late part striped.
 *  add: [from, to] draws minutes that somebody asks for. */
export function DayBar({ x, big, add, label }) {
  const { sh } = x;
  const start = sh.flex ? x.in ?? 605 : sh.start;
  const end = sh.flex ? start + sh.flex : sh.end;
  const stop = x.out ?? NOW;
  return (
    <span className={`tm-bar ${big ? 'big' : ''}`} role="img" aria-label={label}>
      {x.k !== 'O' && <i className={`plan ${x.k === 'A' ? 'miss' : ''} ${x.k === 'V' ? 'away' : ''} ${sh.flex ? 'any' : ''}`} style={span(start, end)} />}
      {x.in != null && x.late > 0 && <i className="late" style={span(sh.start, x.in)} />}
      {x.in != null && <i className={`work ${x.out == null ? 'open' : ''}`} style={span(x.in, sh.flex ? stop : Math.max(x.in, Math.min(stop, end)))} />}
      {x.out != null && !sh.flex && x.out > end && <i className="work more" style={span(end, x.out)} />}
      {add && <i className="add" style={span(add[0], add[1])} />}
      {x.refused?.far && <i className="no" style={{ left: `${at(552)}%` }} />}
    </span>
  );
}
const HOURS = [8, 10, 12, 14, 16, 18, 20];
/** Hours over the bars. With `now` the 12 makes room for the clock. */
export const Axis = ({ now }) => (
  <div className="tm-axis" aria-hidden="true"><div>{HOURS.filter((h) => !now || h !== 12).map((h) => <span key={h} style={{ left: `${at(h * 60)}%` }}>{h}</span>)}{now && <b style={{ left: `${at(NOW)}%` }}>12:40</b>}</div></div>
);
export const Lines = ({ now }) => <div className="tm-lines" aria-hidden="true">{HOURS.map((h) => <i key={h} style={{ left: `${at(h * 60)}%` }} />)}{now && <i className="now" style={{ left: `${at(NOW)}%` }} />}</div>;

/** One day as one mark. Told apart by shape first, colour second. */
export function Mark({ k, size = 14 }) {
  const art = {
    P: <rect x="4" y="5" width="6" height="6" rx="1.500" fill="var(--faint)" />,
    L: <rect x="4" y="1" width="6" height="14" rx="1.500" fill="var(--wait)" />,
    A: <path d="M3 4l8 8M11 4l-8 8" stroke="var(--stop)" strokeWidth="2.800" strokeLinecap="round" />,
    V: <rect x="3.700" y="4.700" width="6.600" height="6.600" rx="1.500" fill="none" stroke="var(--ink)" strokeWidth="1.500" />,
    H: <><rect x="3.700" y="4.700" width="6.600" height="6.600" rx="1.500" fill="none" stroke="var(--faint)" strokeWidth="1.400" /><path d="M4 5h3v6H4z" fill="var(--faint)" /></>,
    N: <circle cx="7" cy="8" r="1.200" fill="var(--perf)" />,
  }[k] || null;
  return <svg width={size} height={(size * 16) / 14} viewBox="0 0 14 16" aria-hidden="true">{art}</svg>;
}
export const Legend = ({ keys = ['P', 'L', 'A', 'V', 'H'] }) => <div className="tm-leg">{keys.map((k) => <span key={k}><Mark k={k} />{WORD[k]}</span>)}</div>;

/** A time you set with the thumb, five minutes at a time. */
export function Clock({ label, v, set, hint, step = 5 }) {
  const to = (d) => set(Math.max(0, Math.min(1435, Math.round((v + d) / step) * step)));
  return (
    <div className="fld"><span>{label}</span>
      <span className="step tm-clock"><button type="button" aria-label={`${label}, earlier`} onClick={() => to(-step)}><Minus size={20} /></button><b>{hm(v)}</b><button type="button" aria-label={`${label}, later`} onClick={() => to(step)}><Plus size={20} /></button></span>
      {hint && <small>{hint}</small>}
    </div>
  );
}
/** The office with its circle, and where the phone really was. */
export function FarMap({ far, h = 120 }) {
  return (
    <div className="tm-far"><MapStamp h={h} r={20} />
      <svg viewBox="0 0 360 120" preserveAspectRatio="xMidYMid slice" width="100%" height={h} aria-hidden="true"><path d="M66 88 172 62" strokeWidth="2" strokeDasharray="5 4" fill="none" className="tm-on-map" /><circle cx="62" cy="89" r="8" className="tm-pin" /></svg>
      <span className="tm-farl">{far}</span>
    </div>
  );
}
/** A sideways strip that opens with the chosen day in view. */
export function Strip({ children, on }) {
  const ref = useRef(null);
  useEffect(() => {
    const box = ref.current; const el = box?.querySelector('[aria-pressed=true]');
    if (el) box.scrollLeft = el.offsetLeft - box.offsetLeft - box.clientWidth / 2 + el.offsetWidth / 2;
  }, [on]);
  return <div className="side tm-strip" ref={ref}>{children}</div>;
}
