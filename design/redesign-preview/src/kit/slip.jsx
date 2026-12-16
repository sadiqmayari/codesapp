import { useRef, useState } from 'react';
import { useApp } from './core.jsx';
import { Money } from './parts.jsx';

const cx = (...a) => a.filter(Boolean).join(' ');

/** An order or a parcel, and nothing else, looks like this. `stub` is the part
 *  under the tear line: it always holds the one next step. */
export function Slip({ children, stub, tone, onOpen, torn, gone, sel, solo, style }) {
  const B = onOpen ? 'button' : 'div';
  return (
    <div className={cx('slip-wrap', gone && 'gone')} style={style}>
      <article className={cx('slip', torn && 'torn', sel && 'sel', (!stub || solo) && 'solo')} data-tone={tone}>
        <B type={onOpen ? 'button' : undefined} className="slip-b" onClick={onOpen}>{children}</B>
        {stub && <div className="slip-s">{stub}</div>}
      </article>
    </div>
  );
}
/** tear(id, done): the stub falls off, the slip folds away, then `done` runs. */
export function useTear() {
  const app = useApp();
  const [st, set] = useState({});
  const busy = useRef({});
  const tear = (id, done) => {
    if (busy.current[id]) return;
    busy.current[id] = true;
    set((s) => ({ ...s, [id]: 'torn' }));
    const fast = window.matchMedia('(prefers-reduced-motion: reduce)').matches || app.still;
    setTimeout(() => set((s) => ({ ...s, [id]: 'gone' })), fast ? 0 : 430);
    setTimeout(() => { done?.(); set((s) => { const n = { ...s }; delete n[id]; return n; }); delete busy.current[id]; }, fast ? 10 : 700);
  };
  return [(id) => ({ torn: !!st[id], gone: st[id] === 'gone' }), tear];
}

/** What the courier takes from the customer. mode: cod · paid · adv · got (already taken) */
export function Collect({ v, mode = 'cod', big, adv }) {
  if (mode === 'paid') return <span className={cx('collect paid', big && 'big')}><i>PREPAID</i><Money v={v} size={big ? 34 : 20} /></span>;
  if (mode === 'got') return <span className={cx('collect paid', big && 'big')}><i>COLLECTED</i><Money v={v} size={big ? 34 : 20} /></span>;
  return <span className={cx('collect', mode, big && 'big')}><i>COLLECT</i><Money v={v} size={big ? 44 : 25} />{adv && big ? <span className="t-sm muted" style={{ display: 'block', marginTop: 5 }}>after Rs {adv.toLocaleString('en-US')} advance</span> : null}</span>;
}

export const STOPS = ['Placed', 'Confirmed', 'Booked', 'On the way', 'Delivered'];
/** The same five stops everywhere. `at` = index of the current stop.
 *  tone: move · wait · stop · go. `back` draws the way home for a return. */
export function Route({ at = 0, tone = 'move', back, labels, times = [], style }) {
  const cells = [];
  for (let i = 0; i < 5; i++) {
    if (i) cells.push(<span key={`s${i}`} className={cx(i <= at && 'd', back && i > at && 'b')} />);
    cells.push(<i key={i} className={cx(i < at && 'd', i === at && 'now')} />);
  }
  return (
    <div style={style}>
      <div className={cx('route', at === 4 && !back ? 'go' : tone, back && 'back')} role="img" aria-label={`${STOPS[at]}${back ? ', coming back' : ''}`}>{cells}</div>
      {labels && <div className="route-l">{STOPS.map((x, i) => <span key={x} className={i > at ? 'off' : ''}><b>{i === 4 && back ? 'Coming back' : x}</b>{times[i] || ' '}</span>)}</div>}
    </div>
  );
}

/** Orders: the route line is the stage switch. items: [{id,label,n}] */
export function Stages({ items, value, onChange }) {
  return (
    <div className="stages" role="tablist" aria-label="Stage">
      {items.map((x) => (
        <button type="button" key={x.id} role="tab" aria-selected={value === x.id} onClick={() => onChange(x.id)}>
          <span>{x.label}</span><b>{x.n}</b><i />
        </button>
      ))}
    </div>
  );
}

/* Code 128 B, so the barcodes on screen really scan. */
const P = '212222,222122,222221,121223,121322,131222,122213,122312,132212,221213,221312,231212,112232,122132,122231,113222,123122,123221,223211,221132,221231,213212,223112,312131,311222,321122,321221,312212,322112,322211,212123,212321,232121,111323,131123,131321,112313,132113,132311,211313,231113,231311,112133,112331,132131,113123,113321,133121,313121,211331,231131,213113,213311,213131,311123,311321,331121,312113,312311,332111,314111,221411,431111,111224,111422,121124,121421,141122,141221,112214,112412,122114,122411,142112,142211,241211,221114,413111,241112,134111,111242,121142,121241,114212,124112,124211,411212,421112,421211,212141,214121,412121,111143,111341,131141,114113,114311,411113,411311,113141,114131,311141,411131,211412,211214,211232,2331112'.split(',');
export function Barcode({ code, h = 46, text = true }) {
  const v = [104, ...[...code].map((c) => c.charCodeAt(0) - 32)];
  const sum = v.reduce((a, x, i) => a + x * (i || 1), 0) % 103;
  const bars = [...v, sum, 106].map((x) => P[x]).join('');
  let x = 0; const rects = [];
  [...bars].forEach((w, i) => { const n = +w; if (i % 2 === 0) rects.push(<rect key={i} x={x} y="0" width={n} height="10" />); x += n; });
  return (
    <span className="col" style={{ alignItems: 'center', gap: 4, background: '#fff', color: '#0E1A2B', padding: '8px 12px 5px', borderRadius: 4 }}>
      <svg viewBox={`0 0 ${x} 10`} preserveAspectRatio="none" width={Math.min(300, x * 1.7)} height={h} fill="currentColor" aria-label={`Barcode ${code}`} style={{ maxWidth: '100%' }}>{rects}</svg>
      {text && <span className="code" style={{ fontSize: 17, letterSpacing: '.08em' }}>{code}</span>}
    </span>
  );
}
export const Code = ({ children, size = 34, w }) => <span className="code" style={{ fontSize: size, width: w }}>{children}</span>;
/** City code in a fixed column, so the names beside it line up. */
export const City = ({ c, size = 36 }) => <span className="code" style={{ fontSize: size, width: Math.round(size * 1.56), flex: 'none', display: 'inline-block' }}>{c}</span>;
