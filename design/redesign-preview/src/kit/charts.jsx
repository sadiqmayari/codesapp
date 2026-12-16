import { useRef, useState } from 'react';
import { fmt as f0, short } from './parts.jsx';

/* Every chart shows a value without touching it, and reads any point when a
   finger or mouse slides over it. The reading sits above the plot, never
   under the finger. Text always uses text colours, never the series colour. */
const rs = (v) => `Rs ${short(v)}`;

function useScrub(n) {
  const [i, set] = useState(null);
  const ref = useRef(null);
  const move = (e) => {
    const r = ref.current.getBoundingClientRect();
    set(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))));
  };
  return [i, { ref, onPointerDown: move, onPointerMove: (e) => { if (e.pointerType === 'mouse' || e.buttons) move(e); }, onPointerLeave: () => set(null), tabIndex: 0, onKeyDown: (e) => { if (e.key === 'ArrowRight') set((x) => Math.min(n - 1, (x ?? -1) + 1)); if (e.key === 'ArrowLeft') set((x) => Math.max(0, (x ?? n) - 1)); } }];
}
const Read = ({ items }) => <div className="ch-read">{items.map((x, k) => <span key={k}>{x.c && <i style={{ background: x.c }} />}<b>{x.v}</b> <span className="muted">{x.l}</span></span>)}</div>;

/** Columns over time. data: [{l:'9 am', v, w}] where w is the same point in the period before. */
export function Columns({ data, h = 132, fmt = rs, name = '', was = 'last week', hi, ticks }) {
  const [i, on] = useScrub(data.length);
  const max = Math.max(...data.map((d) => Math.max(d.v || 0, d.w || 0))) * 1.06;
  const shown = i ?? hi ?? data.reduce((a, d, k) => (d.v > data[a].v ? k : a), 0);
  const d = data[shown];
  const every = ticks || Math.ceil(data.length / 6);
  return (
    <figure className="ch">
      <Read items={[{ c: 'var(--c1)', v: fmt(d.v ?? 0), l: `${d.l}${name ? ` ${name}` : ''}` }, ...(d.w != null ? [{ c: 'var(--c-quiet)', v: fmt(d.w), l: was }] : [])]} />
      <div className="ch-cols" style={{ height: h }} {...on} role="img" aria-label={data.map((x) => `${x.l} ${fmt(x.v ?? 0)}`).join(', ')}>
        {data.map((x, k) => <span key={k} className={k === shown ? 'on' : ''}>{x.w != null && <em style={{ height: `${(x.w / max) * 100}%` }} />}{x.v ? <i style={{ height: `${(x.v / max) * 100}%` }} /> : null}</span>)}
      </div>
      <div className="ch-x">{data.map((x, k) => <span key={k}>{k % every === 0 ? x.l : ''}</span>)}</div>
    </figure>
  );
}

/** Lines over time. series: [{name,c,pts}], target: {v,label} */
export function Lines({ series, labels, h = 170, fmt = rs, target, area, from0 = true }) {
  const n = labels.length;
  const [i, on] = useScrub(n);
  const all = series.flatMap((s) => s.pts.filter((x) => x != null)).concat(target ? [target.v] : []);
  const max = Math.max(...all) * 1.08; const min = from0 ? 0 : Math.min(...all) * 0.94;
  const W = 400; const H = 150;
  const X = (k) => ((k + 0.5) / n) * W; const Y = (v) => H - ((v - min) / (max - min)) * H;
  const last = Math.max(...series.map((s) => s.pts.reduce((a, v, k) => (v != null ? k : a), 0)));
  const at = i ?? last;
  const step = Math.ceil(n / 5);
  return (
    <figure className="ch">
      <Read items={[...series.filter((s) => s.pts[at] != null).map((s) => ({ c: s.c, v: fmt(s.pts[at]), l: s.name })), { v: '', l: labels[at] }]} />
      <div className="ch-plot" style={{ height: h }} {...on}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height="100%" role="img" aria-label={series.map((s) => `${s.name} ends at ${fmt(s.pts[last] ?? 0)}`).join(', ')}>
          {[0.25, 0.5, 0.75, 1].map((g) => <line key={g} x1="0" x2={W} y1={H * g} y2={H * g} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
          {series.map((s) => { const pts = s.pts.map((v, k) => (v == null ? null : `${X(k)},${Y(v)}`)).filter(Boolean); return (
            <g key={s.name}>{area && <polygon points={`${X(0)},${H} ${pts.join(' ')} ${pts[pts.length - 1].split(',')[0]},${H}`} fill={s.c} opacity=".1" />}
              <polyline points={pts.join(' ')} fill="none" stroke={s.c} strokeWidth="2.500" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" strokeDasharray={s.dash ? '5 4' : undefined} /></g>
          ); })}
          {target && <line x1="0" x2={W} y1={Y(target.v)} y2={Y(target.v)} stroke="var(--muted)" strokeWidth="1.500" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
          <line x1={X(at)} x2={X(at)} y1="0" y2={H} stroke="var(--ink)" strokeWidth="1" opacity={i == null ? 0 : 0.5} vectorEffect="non-scaling-stroke" />
        </svg>
        {series.map((s) => s.pts[at] != null && <b key={s.name} className="ch-dot" style={{ left: `${(X(at) / W) * 100}%`, top: `${(Y(s.pts[at]) / H) * 100}%`, background: s.c }} />)}
        {target && <span className="ch-t" style={{ top: `${(Y(target.v) / H) * 100}%` }}>{target.label}</span>}
      </div>
      <div className="ch-x">{labels.map((x, k) => <span key={k}>{k % step === 0 ? x : ''}</span>)}</div>
    </figure>
  );
}

/** Ranked bars: one colour, label on top, value at the end. */
export function Ranked({ rows, fmt = rs, max, onPick, tone }) {
  const m = max || Math.max(...rows.map((r) => r.v));
  return (
    <div className="ch-rank">
      {rows.map((r) => { const T = onPick ? 'button' : 'div'; return (
        <T type={onPick ? 'button' : undefined} key={r.label} onClick={onPick ? () => onPick(r) : undefined}>
          <span className="row between"><span className="row g8 cut">{r.lead}<b className="b6 cut">{r.label}</b></span><span className="code" style={{ fontSize: 20 }}>{fmt(r.v)}</span></span>
          <span className="ch-rb"><i style={{ width: `${Math.max(1.5, (r.v / m) * 100)}%`, background: r.c || tone || 'var(--c1)' }} /></span>
          {r.sub && <span className="t-sm muted">{r.sub}</span>}
        </T>
      ); })}
    </div>
  );
}

/** One whole split into parts, with a legend that carries every value. */
export function Split({ parts, fmt = rs, h = 26, legend = true, onPick }) {
  const sum = parts.reduce((a, p) => a + p.v, 0) || 1;
  return (
    <div className="col g8">
      <div className="ch-split" style={{ height: h }} role="img" aria-label={parts.map((p) => `${p.label} ${fmt(p.v)}`).join(', ')}>{parts.filter((p) => p.v > 0).map((p) => <i key={p.label} style={{ flex: p.v / sum, background: p.c }} />)}</div>
      {legend && <div className="ch-leg">{parts.map((p) => { const T = onPick ? 'button' : 'span'; return <T key={p.label} onClick={onPick ? () => onPick(p) : undefined}><i style={{ background: p.c }} /><span className="muted">{p.label}</span><b className="code" style={{ fontSize: 19 }}>{fmt(p.v)}</b></T>; })}</div>}
    </div>
  );
}

/** Money walk: starts full, loses or gains a piece per row, ends at a total. */
export function Walk({ rows, fmt = rs, onPick }) {
  let run = 0; const top = Math.max(...rows.map((r) => Math.abs(r.total ?? 0)), 1);
  return (
    <div className="ch-walk">
      {rows.map((r) => {
        let a; let b;
        if (r.total != null) { a = 0; b = r.total; run = r.total; } else { a = r.v < 0 ? run + r.v : run; b = r.v < 0 ? run : run + r.v; run += r.v; }
        const l = (Math.max(0, a) / top) * 100; const w = ((Math.max(0, b) - Math.max(0, a)) / top) * 100;
        const T = onPick && r.id ? 'button' : 'div';
        return (
          <T type={T === 'button' ? 'button' : undefined} key={r.label} className={r.total != null ? 'tot' : ''} onClick={T === 'button' ? () => onPick(r) : undefined}>
            <span className="row between"><span className="cut">{r.label}</span><span className="code" style={{ fontSize: r.total != null ? 24 : 20 }}>{r.total == null ? (r.v < 0 ? '−' : '+') : ''}{fmt(Math.abs(r.total ?? r.v))}</span></span>
            <span className="ch-rb"><i style={{ marginLeft: `${l}%`, width: `${Math.max(0.8, w)}%`, background: r.c || (r.total != null ? 'var(--ink)' : r.v < 0 ? 'var(--c-quiet)' : 'var(--c1)') }} /></span>
          </T>
        );
      })}
    </div>
  );
}

/** Heat grid, one hue. v[row][col] 0…1 */
export function Heat({ rows, cols, v, fmt = (x) => `${Math.round(x * 100)}`, name }) {
  const [p, set] = useState(null);
  const top = v.flat().reduce((a, x, i) => (x > a[0] ? [x, i] : a), [0, 0])[1];
  const [r, c] = p || [Math.floor(top / cols.length), top % cols.length];
  return (
    <figure className="ch">
      <Read items={[{ v: fmt(v[r][c]), l: `${name || ''} ${rows[r]}, ${cols[c]}` }]} />
      <div className="ch-heat" style={{ gridTemplateColumns: `34px repeat(${cols.length},1fr)` }}>
        {rows.map((x, i) => [<span key={x} className="t-xs muted">{x}</span>, ...cols.map((y, j) => <button type="button" key={y} aria-label={`${x} ${y} ${fmt(v[i][j])}`} onPointerEnter={() => set([i, j])} onClick={() => set([i, j])} className={i === r && j === c ? 'on' : ''} style={{ background: `color-mix(in srgb,var(--c1) ${Math.round(8 + v[i][j] * 88)}%,var(--paper))` }} />)])}
        <span />{cols.map((y) => <span key={y} className="t-xs muted c">{y}</span>)}
      </div>
    </figure>
  );
}
export function Spark({ pts, w = 92, h = 30, c = 'var(--c1)' }) {
  const max = Math.max(...pts); const min = Math.min(...pts); const s = max - min || 1;
  const xy = pts.map((v, i) => [3 + (i / (pts.length - 1)) * (w - 6), h - 4 - ((v - min) / s) * (h - 8)]);
  const e = xy[xy.length - 1];
  return <svg width={w} height={h} aria-hidden="true"><polyline points={xy.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--perf)" strokeWidth="2" strokeLinejoin="round" /><circle cx={e[0]} cy={e[1]} r="3.500" fill={c} /></svg>;
}
/** Share ring for one percentage. */
export function Ring({ v, size = 64, c = 'var(--go)', children }) {
  const r = size / 2 - 5; const l = 2 * Math.PI * r;
  return <span style={{ position: 'relative', display: 'inline-grid', placeItems: 'center', width: size, height: size, flex: 'none' }}><svg width={size} height={size} style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }} aria-hidden="true"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth="7" /><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={c} strokeWidth="7" strokeDasharray={`${(l * v) / 100} ${l}`} strokeLinecap="round" /></svg><span className="code" style={{ fontSize: size * 0.34 }}>{children ?? `${v}%`}</span></span>;
}
export { f0 as fmtNum, rs as fmtRs };
