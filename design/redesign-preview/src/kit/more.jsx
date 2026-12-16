import { useState } from 'react';
import { CalendarDays, Check, CheckCheck, CornerUpLeft, ExternalLink, Play } from 'lucide-react';
import { Screen, useApp } from './core.jsx';
import { Btn, Field, PickSheet, SheetRef } from './parts.jsx';
import { Thumb } from './art.jsx';

const cx = (...a) => a.filter(Boolean).join(' ');

/** The other pages of a section, as one scrolling line on the section's first
 *  page. items: [{ to, p, label, icon, n, tone }] */
export function Tools({ items }) {
  const app = useApp();
  return (
    <nav className="side tools" aria-label="More pages">
      {items.map((x) => <button type="button" key={x.label} className="chip" aria-current={x.to === app.id ? 'page' : undefined} onClick={() => app.go(x.to, x.p, { push: true })}>{x.icon && <x.icon size={18} />}{x.label}{x.n ? <span className={cx('n', x.tone)}>{x.n}</span> : null}</button>)}
    </nav>
  );
}

/** The one period filter for every report. Values read like a sentence. */
export const PERIODS = [{ id: 'today', label: 'Today', sub: 'Wed 16 Dec' }, { id: 'yesterday', label: 'Yesterday', sub: 'Tue 15 Dec' }, { id: 'week', label: 'This week', sub: '14 to 16 Dec' }, { id: 'month', label: 'This month', sub: '1 to 16 Dec' }, { id: 'last', label: 'Last month', sub: 'November' }, { id: 'd30', label: 'Last 30 days', sub: '17 Nov to 16 Dec' }, { id: 'pick', label: 'Pick dates', sub: 'From and to' }];
export function Period({ value, onChange, only }) {
  const app = useApp();
  const list = only ? PERIODS.filter((x) => only.includes(x.id)) : PERIODS;
  const cur = PERIODS.find((x) => x.id === value) || list[0];
  return <button type="button" className="chip" aria-haspopup="dialog" onClick={() => app.open(<PickSheet title="Which days?" value={cur.id} options={list} onPick={(v) => { onChange?.(v); app.close(); }} />)}><CalendarDays size={18} />{cur.label}<span className="muted" style={{ fontWeight: 500 }}>{cur.sub}</span></button>;
}

/** Two columns of plain facts. rows: [[label, value]] */
export const KV = ({ rows }) => <dl className="kv">{rows.map(([k, v]) => <div key={typeof k === 'string' ? k : undefined}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

/** What happened, newest first. items: [{ t, s, tone }] */
export const Timeline = ({ items }) => <ol className="scans">{items.map((x, i) => <li key={i} className={i === 0 ? 'now' : ''} style={x.tone ? { '--c': `var(--${x.tone})` } : null}><b>{x.t}</b>{x.s && <span>{x.s}</span>}{x.more}</li>)}</ol>;

/** A picture or a video, drawn from the sample products. ratio: '4/5' '1/1' '9/16' '16/9' */
export function Pic({ p, ratio = '4/5', play, dur, text, children, style, round = 8 }) {
  return (
    <span className="pic" style={{ aspectRatio: ratio, background: `linear-gradient(160deg,color-mix(in srgb,${p?.c?.[1] || '#EDE7DA'} 62%,#fff),color-mix(in srgb,${p?.c?.[0] || '#B99B72'} 46%,#fff))`, borderRadius: round, ...style }}>
      <span className="pic-a"><Thumb p={p} size={200} /></span>
      {text && <span className="pic-t">{text}</span>}
      {play && <span className="pic-p"><Play size={22} fill="currentColor" /></span>}
      {dur && <span className="pic-d">{dur}</span>}
      {children}
    </span>
  );
}

/** A WhatsApp message as the customer gets it. buttons: ['Confirm order', …] */
export function WaBubble({ head, pic, body, foot, buttons = [], at = '12:40', bare }) {
  const b = (
    <div className="wab"><div className="wab-b">{pic && <Pic p={pic} ratio="16/9" round={8} />}{head && <b className="wab-h">{head}</b>}<span style={{ whiteSpace: 'pre-line' }}>{body}</span>{foot && <small>{foot}</small>}<em>{at}</em></div>
      {buttons.map((x) => { const t = typeof x === 'string' ? { label: x } : x; return <span key={t.label} className="wab-k">{t.url ? <ExternalLink size={16} /> : <CornerUpLeft size={16} />}{t.label}</span>; })}</div>
  );
  return bare ? b : <div className="wabg">{b}</div>;
}

/** A long form cut into short steps. steps: [{ title, body, ok, why, next }]
 *  ok=false keeps Next off and `why` says what is missing. */
export function Wizard({ title, steps, finish, onFinish, start = 0, kind = 'go' }) {
  const app = useApp();
  const [i, set] = useState(start);
  const s = steps[i]; const last = i === steps.length - 1; const ok = s.ok !== false;
  return (
    <Screen title={s.title} sub={`${title} · ${i + 1} of ${steps.length}`} back={i ? () => set(i - 1) : undefined}
      under={<div className="wz" aria-hidden="true">{steps.map((x, k) => <i key={x.title} className={k < i ? 'd' : k === i ? 'now' : ''} />)}</div>}
      foot={<Btn kind={last ? kind : 'ink'} full disabled={!ok} onClick={() => (last ? onFinish?.() : set(i + 1))}>{!ok && s.why ? s.why : last ? finish : s.next || 'Next'}</Btn>}>
      <div className="wz-b">
        <ol className="wz-l only-wide">{steps.map((x, k) => <li key={x.title} className={k === i ? 'now' : k < i ? 'd' : ''}><button type="button" disabled={k > i} onClick={() => set(k)}><span>{k < i ? <Check size={15} strokeWidth={3.4} /> : k + 1}</span>{x.title}</button></li>)}</ol>
        <div className="stack" key={i}>{s.body}</div>
      </div>
    </Screen>
  );
}

/** One month. December 2026 starts on a Tuesday (first = 1, Monday = 0).
 *  cell: (day) => node shown under the number. `tall` gives room for content on a laptop. */
export function MonthGrid({ month = 'December 2026', first = 1, days = 31, today = 16, value, onPick, cell, tall }) {
  return (
    <div className={cx('mg', tall && 'tall')} role="grid" aria-label={month}>
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="mg-d">{d}</span>)}
      {Array.from({ length: first }, (_, i) => <span key={`e${i}`} />)}
      {Array.from({ length: days }, (_, i) => i + 1).map((d) => <button type="button" key={d} className={cx('mg-c', d === today && 'today', d === value && 'on')} aria-label={`${d} ${month.split(' ')[0]}`} aria-pressed={d === value} onClick={() => onPick?.(d)}><b>{d}</b>{cell?.(d)}</button>)}
    </div>
  );
}

/** Steps somebody works through once. items: [{ t, s, done, now, action }] */
export const Checks = ({ items }) => (
  <ol className="cks">{items.map((x, i) => <li key={i} className={x.done ? 'd' : x.now ? 'now' : ''}><span className="cks-n">{x.done ? <Check size={17} strokeWidth={3.4} /> : i + 1}</span><div className="grow"><b>{x.t}</b>{x.s && <span>{x.s}</span>}{x.action && <div className="mt8">{x.action}</div>}</div></li>)}</ol>
);

/** A real paper document: payslip, invoice, printed sheet. White in both themes. */
export const Doc = ({ title, no, lead, children }) => <article className="doc"><header><div className="grow">{lead}<h2>{title}</h2></div>{no && <span className="code" style={{ fontSize: 22 }}>{no}</span>}</header>{children}</article>;

/** Pick a number by sliding. The value stands above the track, never under the finger. */
export function Slider({ label, v, set, min = 0, max = 100, step = 1, fmt = (x) => x, hint }) {
  return (
    <label className="sl"><span className="row between"><span className="t-sm b6 muted">{label}</span><span className="code" style={{ fontSize: 26 }}>{fmt(v)}</span></span>
      <input type="range" min={min} max={max} step={step} value={v} style={{ '--v': `${((v - min) / (max - min)) * 100}%` }} onInput={(e) => set(+e.target.value)} aria-label={label} />{hint && <small>{hint}</small>}</label>
  );
}

/** A place to add a file. `sample` is the name it gets in the preview. */
export function Drop({ title = 'Choose a file', sub, icon: I, sample = 'file.xlsx', onPick, thumb }) {
  const [f, set] = useState(null);
  return f ? (
    <div className="drop has">{thumb}<span className="grow"><b className="cut" style={{ display: 'block' }}>{f}</b><span className="t-sm muted">Added just now</span></span><button type="button" className="lk" onClick={() => { set(null); onPick?.(null); }}>Change</button></div>
  ) : (
    <button type="button" className="drop" onClick={() => { set(sample); onPick?.(sample); }}>{I && <I size={26} strokeWidth={1.9} />}<b>{title}</b>{sub && <span className="t-sm muted">{sub}</span>}</button>
  );
}

/** The stamp lands when something becomes final: order made, statement applied,
 *  payroll approved. Never for ordinary saves.
 *  const [stamp, hit] = useStamp();  hit('Applied', () => app.back());  {stamp} */
export function useStamp() {
  const app = useApp();
  const [t, set] = useState(null);
  const hit = (text, done) => { set(text); setTimeout(() => { set(null); done?.(); }, app.still ? 0 : 1150); };
  return [t && <div className="stampw"><div className="stamp">{t}</div></div>, hit];
}
