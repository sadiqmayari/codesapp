import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronRight, Info, Minus, Plus, Search as SearchI, X } from 'lucide-react';
import { useApp } from './core.jsx';

const cx = (...a) => a.filter(Boolean).join(' ');
/** Anything tappable that has no job in the preview says so instead of doing nothing. */
const tap = (app, { to, p, onClick, label }) => onClick || (() => (to ? app.go(to, p) : app.note(label)));
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => typeof x === 'string').join('').trim() : '');

/* ---------------------------------------------------------------- buttons */
/** kind: go (the one main action) · ink · line · soft · quiet · stop · stopf */
export function Btn({ kind = 'line', size, full, grow, icon: I, to, p, onClick, busy, disabled, children, className, ...rest }) {
  const app = useApp();
  return (
    <button type="button" className={cx('btn', kind, size, full && 'full', grow && 'grow', className)} disabled={disabled || busy}
      onClick={tap(app, { to, p, onClick, label: textOf(children) })} {...rest}>
      {busy ? <span className="spin" /> : I ? <I size={size === 'sm' ? 18 : 20} strokeWidth={2.3} /> : null}
      {children}
    </button>
  );
}
export function IconBtn({ icon: I, label, n, tone = 'stop', to, p, onClick, sm, paper, size = 23, ...rest }) {
  const app = useApp();
  return (
    <button type="button" className={cx('ib', sm && 'sm', paper && 'on-paper')} aria-label={label} title={label} onClick={tap(app, { to, p, onClick, label })} {...rest}>
      <I size={size} />{n ? <span className={`n ${tone}`}>{n > 99 ? '99+' : n}</span> : null}
    </button>
  );
}
/** Quiet text action, for a card header or the end of a row. */
export function Link({ children, to, p, onClick, icon: I, tone }) {
  const app = useApp();
  return <button type="button" className={cx('lk', tone && `c-${tone}`)} onClick={tap(app, { to, p, onClick, label: textOf(children) })}>{I && <I size={18} />}{children}</button>;
}

/* ------------------------------------------------------------ choose one */
export function Chip({ on, n, children, onClick, sm, icon: I }) {
  return <button type="button" className={cx('chip', sm && 'sm')} aria-pressed={!!on} onClick={onClick}>{I && <I size={17} />}{children}{n != null && <span className="k">{n}</span>}</button>;
}
/** One scrolling line of filters. items: [{id,label,n}] */
export function Chips({ items, value, onChange, lead, tail }) {
  const box = useRef(null);
  /* The chosen one is never half hidden at the edge. */
  useEffect(() => { const b = box.current; const e = b?.querySelector('[aria-pressed=true]'); if (!e || b.scrollWidth <= b.clientWidth) return; const l = e.offsetLeft - b.offsetLeft; if (l < b.scrollLeft || l + e.offsetWidth > b.scrollLeft + b.clientWidth - 24) b.scrollLeft = l - 48; }, [value]);
  return (
    <div className="side" role="tablist" ref={box}>
      {lead}
      {items.map((x) => <Chip key={x.id} on={value === x.id} n={x.n} icon={x.icon} onClick={() => onChange(x.id)}>{x.label}</Chip>)}
      {tail}
    </div>
  );
}
export function Seg({ items, value, onChange }) {
  return (
    <div className="seg" role="tablist">
      {items.map((x) => { const o = typeof x === 'string' ? { id: x, label: x } : x; return (
        <button type="button" key={o.id} role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)}>{o.label}{o.n ? <span className="n quiet">{o.n}</span> : null}</button>
      ); })}
    </div>
  );
}
export function Tabs({ items, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((x) => <button type="button" key={x.id} role="tab" aria-selected={value === x.id} onClick={() => onChange(x.id)}>{x.label}{x.n ? <span className="n quiet">{x.n}</span> : null}</button>)}
    </div>
  );
}
/** A filter that opens a list. Shows its value, never a bare label. */
export function Pick({ label, value, options, onChange, icon: I, sm, title }) {
  const app = useApp();
  const cur = options.find((o) => (o.id ?? o) === value);
  const show = () => app.open(<PickSheet title={title || label} value={value} options={options} onPick={(v) => { onChange?.(v); app.close(); }} />);
  return <button type="button" className={cx('chip', sm && 'sm')} aria-haspopup="dialog" aria-label={label} onClick={show}>{I && <I size={17} />}{cur?.label ?? cur ?? label}<ChevronDown size={17} /></button>;
}
export function PickSheet({ title, value, options, onPick, sub }) {
  const { Sheet } = SheetRef;
  return (
    <Sheet title={title} sub={sub} flush>
      {options.map((o) => { const x = typeof o === 'string' ? { id: o, label: o } : o; return (
        <button type="button" key={x.id} className="li li-sep" aria-selected={x.id === value} onClick={() => onPick(x.id)}>
          {x.lead}<span className="grow"><span className="li-t">{x.label}</span>{x.sub && <span className="li-s" style={{ display: 'block' }}>{x.sub}</span>}</span>
          {x.trail}{x.id === value && <Check size={21} strokeWidth={3} />}
        </button>
      ); })}
    </Sheet>
  );
}
/** Set by kit/index.jsx; avoids an import loop between core and parts. */
export const SheetRef = { Sheet: () => null };

/** Phone action list. items: [{label,icon,onClick|to,tone,sub}] */
export function ActionSheet({ title, sub, items }) {
  const app = useApp();
  const { Sheet } = SheetRef;
  return (
    <Sheet title={title} sub={sub} flush>
      {items.filter(Boolean).map((x) => (
        <button type="button" key={x.label} className={cx('li li-sep', x.tone && `c-${x.tone}`)} onClick={() => { app.close(); tap(app, { ...x, label: x.label })(); }}>
          {x.icon && <x.icon size={22} />}<span className="grow"><span className="li-t">{x.label}</span>{x.sub && <span className="li-s" style={{ display: 'block' }}>{x.sub}</span>}</span>
        </button>
      ))}
    </Sheet>
  );
}
/** For the few actions that cannot be undone. Say the result on the button. */
export function ConfirmSheet({ title, children, yes, kind = 'stopf', onYes, no = 'Keep it' }) {
  const app = useApp();
  const { Sheet } = SheetRef;
  return (
    <Sheet title={title} foot={<><Btn grow onClick={app.close}>{no}</Btn><Btn kind={kind} grow onClick={() => { app.close(); onYes?.(); }}>{yes}</Btn></>}>
      <div className="t-md">{children}</div>
    </Sheet>
  );
}

/* ---------------------------------------------------------------- display */
export function Tag({ tone, children, ai, icon: I }) { return <span className={cx('tag', tone, ai && 'ai')}>{I && <I size={14} strokeWidth={2.5} />}{children}</span>; }
export function N({ children, tone }) { return children ? <span className={cx('n', tone)}>{children > 99 ? '99+' : children}</span> : null; }
export const fmt = (v) => Math.round(Math.abs(v)).toLocaleString('en-US');
export const short = (v) => { const a = Math.abs(v); return a >= 1e6 ? `${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}m` : a >= 1e4 ? `${Math.round(a / 1e3)}k` : fmt(a); };
/** Money in the label face. size in px. `sh` shortens to 4.12m. */
export function Money({ v, size = 22, sh, sign, cur = 'Rs', tone }) {
  return <span className={cx('money', tone && `c-${tone}`)} style={{ fontSize: size }}>{v < 0 ? '−' : sign && v > 0 ? '+' : ''}<small>{cur}</small>{sh ? short(v) : fmt(v)}</span>;
}
export function Delta({ v, good = 'up', unit = '%', vs }) {
  const up = v >= 0; const ok = v === 0 ? null : (good === 'up') === up;
  return <span className={cx('t-sm b7 nw', ok == null ? 'muted' : ok ? 'c-go' : 'c-stop')}>{up ? '▲' : '▼'} {Math.abs(v)}{unit}{vs && <span className="muted b5"> {vs}</span>}</span>;
}
export function Card({ title, link, children, pad = true, className, ink, ai, style, sub }) {
  return (
    <section className={cx('card', ink && 'ink', ai && 'ai-box', className)} style={style}>
      {title && <div className="card-h"><div className="grow"><h2 className="h">{title}</h2>{sub && <div className="t-sm muted">{sub}</div>}</div>{link}</div>}
      {pad ? <div className="card-b" style={title ? null : { paddingTop: 16 }}>{children}</div> : children}
    </section>
  );
}
export function Sec({ children, link }) { return <div className="sec"><h2 className="h">{children}</h2>{link}</div>; }
/** One line in a list. Give `to` or `onClick` to make the whole row a button. */
export function Row({ lead, title, sub, val, trail, to, p, onClick, chev, on, wrap, tone, children, still }) {
  const app = useApp();
  const act = !still && (to || onClick);
  const T = act ? 'button' : 'div';
  return (
    <T type={act ? 'button' : undefined} className={cx('li', lead && 'lead')} aria-current={on ? 'true' : undefined} onClick={act ? tap(app, { to, p, onClick }) : undefined}>
      {lead}
      <span className="grow">
        <span className={cx('li-t', !wrap && 'cut', tone && `c-${tone}`)} style={{ display: 'block' }}>{title}</span>
        {sub && <span className={cx('li-s', !wrap && 'cut2')}>{sub}</span>}
        {children}
      </span>
      {val != null && <span className="val">{val}</span>}
      {trail}
      {(chev ?? (act && !trail)) && <ChevronRight className="chev" size={20} />}
    </T>
  );
}
export function Note({ tone, children, action, icon: I }) {
  const Ic = I || (tone === 'stop' || tone === 'wait' ? AlertTriangle : tone === 'go' ? Check : Info);
  return <div className={cx('note', tone)}><Ic size={19} strokeWidth={2.4} /><div className="grow">{children}{action && <div className="mt8">{action}</div>}</div></div>;
}
/** label over a number. Use at most one Hero per screen. */
export function Figure({ label, children, sub, to, p, onClick }) {
  const app = useApp();
  const act = to || onClick; const T = act ? 'button' : 'div';
  return <T type={act ? 'button' : undefined} className="col g2" style={{ alignItems: 'flex-start' }} onClick={act ? tap(app, { to, p, onClick }) : undefined}><span className="t-sm muted b6">{label}</span><span>{children}</span>{sub && <span className="t-sm muted">{sub}</span>}</T>;
}
/** Small grid of figures on one sheet of paper, split by hairlines. */
export function Figures({ items, cols }) {
  return (
    <div className="card figs" style={{ '--cols': cols || Math.min(items.length, 4) }}>
      {items.map((x) => <div key={x.label}><Figure label={x.label} sub={x.sub} to={x.to} p={x.p} onClick={x.onClick}>{typeof x.value === 'string' || typeof x.value === 'number' ? <span className="code" style={{ fontSize: 30 }}>{x.value}</span> : x.value}</Figure></div>)}
    </div>
  );
}
export function Empty({ icon: I, title, children, action }) {
  return <div className="col c" style={{ alignItems: 'center', padding: '44px 28px', gap: 8 }}>{I && <I size={34} strokeWidth={1.7} className="muted" />}<b className="t-lg b8">{title}</b><div className="muted" style={{ maxWidth: 300 }}>{children}</div>{action && <div className="mt8">{action}</div>}</div>;
}
export function Meter({ v, tone, parts, h }) {
  return <div className={cx('meter', tone)} style={h ? { height: h, borderRadius: h / 2 } : null}>{parts ? parts.map((x, i) => <i key={i} style={{ width: `${x.v}%`, background: x.c }} />) : <i style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />}</div>;
}

/* ------------------------------------------------------------------ input */
export function Field({ label, hint, value, onChange, placeholder, type = 'text', ai, area, unit, lead, trail, mode }) {
  const [v, set] = useState(value ?? '');
  useEffect(() => { set(value ?? ''); }, [value]);
  const on = (e) => { set(e.target.value); onChange?.(e.target.value); };
  return (
    <label className="fld"><span>{label}</span>
      {area ? <textarea className={cx('inp', ai && 'filled-ai')} value={v} placeholder={placeholder} onInput={on} rows={area === true ? 3 : area} />
        : <span className={cx('inp', ai && 'filled-ai')}>{lead}<input type={type} inputMode={mode} value={v} placeholder={placeholder} onInput={on} />{unit && <span className="muted">{unit}</span>}{trail}</span>}
      {hint && <small>{hint}</small>}
    </label>
  );
}
/** A field you choose from. Opens a list. */
export function Choose({ label, value, options, onChange, hint, lead, ai }) {
  const app = useApp();
  const cur = options.find((o) => (o.id ?? o) === value);
  return (
    <div className="fld"><span>{label}</span>
      <button type="button" className={cx('inp', ai && 'filled-ai')} onClick={() => app.open(<PickSheet title={label} value={value} options={options} onPick={(x) => { onChange?.(x); app.close(); }} />)}>
        {lead}<span className="grow cut">{cur?.label ?? cur ?? value}</span><ChevronDown size={20} className="muted" /></button>
      {hint && <small>{hint}</small>}
    </div>
  );
}
export function Stepper({ v, set, min = 0, max = 999 }) {
  return <span className="step"><button type="button" aria-label="Less" onClick={() => set(Math.max(min, v - 1))}><Minus size={20} /></button><b>{v}</b><button type="button" aria-label="More" onClick={() => set(Math.min(max, v + 1))}><Plus size={20} /></button></span>;
}
export function Switch({ on, set, label }) { return <button type="button" role="switch" aria-checked={!!on} aria-label={label} className="hit" style={{ width: 66, margin: -6 }} onClick={(e) => { e.stopPropagation(); set?.(!on); }}><span className={cx('sw', on && 'on')} /></button>; }
/** A setting you turn on or off. The whole row is the target. */
export function Toggle({ title, sub, on, set, lead }) {
  const [v, s] = useState(!!on);
  useEffect(() => { s(!!on); }, [on]);
  const flip = () => { s(!v); set?.(!v); };
  return <button type="button" role="switch" aria-checked={v} className={cx('li', lead && 'lead')} onClick={flip}>{lead}<span className="grow"><span className="li-t">{title}</span>{sub && <span className="li-s" style={{ display: 'block' }}>{sub}</span>}</span><span className={cx('sw', v && 'on')} /></button>;
}
export function Tick({ on, set, round, label }) { return <button type="button" role="checkbox" aria-checked={!!on} aria-label={label || 'Select'} className="hit" onClick={(e) => { e.stopPropagation(); set?.(!on); }}><span className={cx('ck', on && 'on', round && 'round')}><Check size={17} strokeWidth={3.4} /></span></button>; }
/** Big choice. options: [{id,label,sub,lead,trail}] */
export function Options({ options, value, onChange, cols }) {
  return (
    <div role="radiogroup" className={cols ? 'grid2' : 'col g8'}>
      {options.map((o) => <button type="button" key={o.id} role="radio" aria-checked={value === o.id} className="opt" onClick={() => onChange(o.id)}>{o.lead}<span className="grow"><b className="b7" style={{ display: 'block', lineHeight: 1.25 }}>{o.label}</b>{o.sub && <span className="t-sm muted">{o.sub}</span>}</span>{o.trail}</button>)}
    </div>
  );
}
export function Search({ placeholder = 'Search', value, onChange, auto, trail }) {
  const [v, set] = useState(value ?? '');
  const ref = useRef(null);
  const app = useApp();
  useEffect(() => { if (auto && !app.still) ref.current?.focus({ preventScroll: true }); }, []);
  return <label className="inp search"><SearchI size={20} className="muted" /><input ref={ref} value={v} placeholder={placeholder} onInput={(e) => { set(e.target.value); onChange?.(e.target.value); }} aria-label={placeholder} />{v ? <button type="button" className="hit" aria-label="Clear" onClick={(e) => { e.preventDefault(); set(''); onChange?.(''); }}><X size={19} /></button> : trail}</label>;
}

/* ------------------------------------------------------- cards or a table */
/** A list that is cards on a phone and a table on a laptop.
 *  cols: [{id,label,r,cell:(row)=>…}]  card:(row)=>node  onOpen:(row)=>…  */
export function DataList({ cols, rows, card, onOpen, keyOf = (r, i) => r.id ?? i, title, link, foot, raw }) {
  const app = useApp();
  if (!app.wide) {
    const list = rows.map((r, i) => {
      const inner = card(r, i);
      return raw ? <div key={keyOf(r, i)}>{inner}</div>
        : <button type="button" key={keyOf(r, i)} className="li" style={{ alignItems: 'stretch' }} onClick={() => (onOpen ? onOpen(r) : app.note())}><span className="grow">{inner}</span></button>;
    });
    return raw ? <div className="stack">{list}</div> : <Card title={title} link={link} pad={false}>{list}{foot}</Card>;
  }
  return (
    <Card title={title} link={link} pad={false}>
      <div className="scroll-x">
        <table className="tbl">
          <thead><tr>{cols.map((c) => <th key={c.id} className={c.r ? 'r' : ''}>{c.label}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={keyOf(r, i)} className="tap" onClick={() => (onOpen ? onOpen(r) : app.note())}>{cols.map((c) => <td key={c.id} className={c.r ? 'r' : ''}>{c.cell ? c.cell(r) : r[c.id]}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {foot}
    </Card>
  );
}
/** Shows itself only when something is unsaved. Put it in Screen foot. */
export function SaveBar({ dirty, onSave, onDrop }) {
  const app = useApp();
  if (!dirty) return null;
  return <div className="row"><Btn grow onClick={onDrop}>Discard</Btn><Btn kind="go" grow onClick={() => { onSave?.(); app.toast('Saved'); }}>Save changes</Btn></div>;
}
