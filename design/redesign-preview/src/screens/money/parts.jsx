/* Pieces that more than one money page uses. */
import { useState } from 'react';
import { Check, Copy, Download, Share2 } from 'lucide-react';
import { Btn, City, Courier, Money, Route, Sheet, fmt, useApp } from '../../kit/index.jsx';
import { CITY, COURIERS } from '../../data/shop.js';
import { AGE } from '../today/today.jsx';
import { BANDS, SHOPNAME, bandOf, dayAgo, moneyOf } from './data.js';

export { AGE };
const cx = (...a) => a.filter(Boolean).join(' ');

/** A square in the colour of an age, used as the icon of a filter chip. */
export const swatch = (i) => () => <i className="mny-sw" style={{ background: AGE[i] }} />;

/** How old the money is. All bars on a page share one scale (`max`), so a
 *  longer bar is more money and a darker bar is older money. */
export function AgeBar({ ages, max, h = 16 }) {
  const sum = ages.reduce((a, b) => a + b, 0);
  return (
    <span className="mny-age" style={{ height: h }} role="img" aria-label={ages.map((v, i) => `${BANDS[i].label} Rs ${fmt(v)}`).join(', ')}>
      {ages.map((v, i) => (v > 0 ? <i key={i} style={{ width: `${(v / (max || sum)) * 100}%`, background: AGE[i] }} /> : null))}
    </span>
  );
}
/** Days chip, in words when it is too old. */
export const Days = ({ d }) => <span className={cx('wt', d > 60 ? 'stop' : d > 30 ? 'wait' : '')}>{d} {d === 1 ? 'day' : 'days'}</span>;

/** Every parcel of a statement as one small square. The few that do not match
 *  stand out without reading a number. */
export function MatchGrid({ n, bad = [], done, read }) {
  return (
    <div className={cx('mny-grid', n < 100 && 'few', done && 'done')} role="img" aria-label={`${n - bad.length} of ${n} parcels match`}>
      {Array.from({ length: n }, (_, i) => { const b = bad.find((x) => x.at === i); return <i key={i} className={read != null && i > read * n ? 'off' : b ? (b.ok ? 'ok' : 'bad') : ''} />; })}
    </div>
  );
}

/** Two records that say different things. a and b: [who, what, amount] */
export function Versus({ a, b }) {
  const side = ([who, what, v]) => <span><b>{who}</b>{v != null && <Money v={v} size={28} />}<em>{what}</em></span>;
  return <div className="mny-vs">{side(a)}<i aria-hidden="true">≠</i>{side(b)}</div>;
}

/** The tick a bookkeeper puts next to a line once it is in the accounts. */
export function BookTick({ on, set, label }) {
  return <button type="button" role="checkbox" aria-checked={!!on} aria-label={label} title={label} className="mny-bt" onClick={(e) => { e.stopPropagation(); set(!on); }}><span className={cx('ck', on && 'on')}><Check size={17} strokeWidth={3.4} /></span></button>;
}

/** A message that is ready to send. `pick` is what it is about. */
export function MessageSheet({ title, sub, text, btn = 'Copy message', onCopy }) {
  const app = useApp();
  const [t, set] = useState(text);
  const lines = t.split('\n').reduce((a, x) => a + Math.max(1, Math.ceil(x.length / 36)), 1);
  return (
    <Sheet title={title} sub={sub} foot={<Btn kind="go" full icon={Copy} onClick={() => { app.close(); onCopy?.(t); }}>{btn}</Btn>}>
      <textarea className="inp mny-msg" value={t} rows={Math.min(16, lines)} aria-label="Message" onInput={(e) => set(e.target.value)} />
      <p className="t-sm muted">Change what you like. Paste it into WhatsApp or an email to the courier.</p>
    </Sheet>
  );
}
/** The same polite letter for old parcels and for short payments. */
export function askText(k, rows, kind) {
  const c = COURIERS[k].name; const n = rows.length; const one = n === 1;
  const head = kind === 'short'
    ? `${one ? 'This parcel was' : `These ${n} parcels were`} paid short on your statement. Rs ${fmt(rows.reduce((a, x) => a + x.miss, 0))} is missing.`
    : `${one ? 'This parcel is' : `These ${n} parcels are`} delivered, but the money has not reached us. Total: Rs ${fmt(rows.reduce((a, x) => a + x.v, 0))}.`;
  const line = (x) => (kind === 'short' ? `#${x.id}: collected Rs ${fmt(x.due)}, you paid Rs ${fmt(x.paid)}` : `${x.track}  #${x.id}  Rs ${fmt(x.v)}, delivered ${dayAgo(x.d)}`);
  const more = n > 5 ? `\nand ${n - 5} more, the full list is in the file` : '';
  return `Assalam o alaikum ${c} team,\n\n${head}\n\n${rows.slice(0, 5).map(line).join('\n')}${more}\n\nPlease tell us on which day you will pay. Thank you.\n${SHOPNAME}, Finance`;
}

/** One delivered parcel: where it stands and what can be done about its money. */
export function ParcelSheet({ k, x, onAsk, onPaid }) {
  const app = useApp();
  return (
    <Sheet title={`#${x.id}`} sub={`${COURIERS[k].name} · ${x.track}`} lead={<Courier k={k} big />}
      foot={<><Btn grow onClick={() => { app.close(); onAsk(x); }}>Ask {COURIERS[k].name}</Btn><Btn kind="go" grow onClick={() => { app.close(); onPaid(x); }}>Mark as paid</Btn></>}>
      <div className="row g12"><City c={x.city} /><span className="grow"><b className="b8 t-lg" style={{ display: 'block' }}>{x.who}</b><span className="muted t-sm">{CITY[x.city]}</span></span><Money v={x.v} size={32} /></div>
      <Route at={4} />
      <dl className="kv">
        <div><dt>Delivered</dt><dd>{dayAgo(x.d)}</dd></div>
        <div><dt>Money is open for</dt><dd><Days d={x.d} /></dd></div>
        <div><dt>On a statement</dt><dd>{x.st ? 'Yes, on the one to check' : 'Not on any'}</dd></div>
      </dl>
      <div className="row g8"><Btn grow size="sm" onClick={() => app.toast('Tracking number copied')} icon={Copy}>Copy number</Btn><Btn grow size="sm" to="search">Find this order</Btn></div>
    </Sheet>
  );
}

/** Still on its way to the bank: new, or applied with a payday (`Thu 17 Dec`) ahead. */
export const comes = (x) => x.st === 'new' || /^(Thu|Fri)/.test(x.came);

/** Collected, what was taken off, what reaches the bank. Short bars on purpose:
 *  the eye should see that most of the money arrives. */
export function Cuts({ x, fix }) {
  const t = moneyOf(x);
  const part = (g, name, sum) => (
    <div className="mny-cut">
      <div className="row between b7"><span>{name}</span><Money v={-sum} size={22} /></div>
      {t.rows.filter((r) => r[2] === g).map(([l, v]) => <div key={l} className="row between t-sm"><span className="muted">{l}</span><span className="code mny-mut">{fmt(v)}</span></div>)}
    </div>
  );
  const w = (v) => `${(v / t.collected) * 100}%`;
  return (
    <div className="mny-cuts">
      <div className="row between base"><span className="b7">Collected from customers</span><Money v={t.collected} size={26} /></div>
      <span className="mny-flow" aria-hidden="true"><i style={{ width: w(t.net), background: 'var(--go)' }} /><i style={{ width: w(t.charges), background: 'var(--muted)' }} /><i style={{ width: w(t.taxes), background: 'var(--c-quiet)' }} /></span>
      {part(0, `${COURIERS[x.courier].name} charges`, t.charges)}
      {part(1, 'Taxes', t.taxes)}
      {fix ? <div className="mny-cut"><div className="row between b7"><span>Your correction</span><Money v={fix.v} sign size={22} /></div><span className="t-sm muted">{fix.why}</span></div> : null}
      <div className="row between base mny-net"><span className="b8">{comes(x) ? 'Reaches your bank' : 'Reached your bank'}</span><Money v={t.net + (fix?.v || 0)} size={32} tone="go" /></div>
    </div>
  );
}

/** Download and share under a paper. */
export const PaperFoot = ({ name }) => { const app = useApp(); return <><Btn grow icon={Share2} onClick={() => app.note('Sharing')}>Share</Btn><Btn grow kind="ink" icon={Download} onClick={() => { app.close(); app.toast(`${name} saved as PDF`); }}>Save as PDF</Btn></>; };
export { bandOf };
