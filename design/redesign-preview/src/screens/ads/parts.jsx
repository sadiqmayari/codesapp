/* The signature of this area: every ad is drawn against one line, 1.9 back per
   rupee. Right of it you earn, left of it you pay. Changes are collected first
   and only go live together. */
import { useState } from 'react';
import { Check } from 'lucide-react';
import { Btn, Channel, Note, Sheet, Thumb, Tick, fmt, useApp, useShop, useStamp } from '../../kit/index.jsx';
import { prod } from '../../data/shop.js';
import { ADS } from '../../data/facts.js';

export const cx = (...a) => a.filter(Boolean).join(' ');
export const EVEN = ADS.even; const TOP = 4;
export const PLAT = { fp: 'Facebook and Instagram', tt: 'TikTok', gg: 'Google' };
const pos = (v) => `${(Math.min(TOP, v) / TOP) * 100}%`;

/** One value against the line. The bar starts at the line, not at zero. */
export function Even({ v, tall, label }) {
  const up = v >= EVEN;
  return <span className={cx('ad-even', tall && 'tall')} role="img" aria-label={`${v} back per rupee, the line is ${EVEN}`}><i className={up ? 'up' : 'down'} style={up ? { left: pos(EVEN), width: `calc(${pos(v)} - ${pos(EVEN)})` } : { left: pos(v), width: `calc(${pos(EVEN)} - ${pos(v)})` }} /><b />{label && <em>{EVEN}</em>}</span>;
}
export const Word = ({ v }) => <span className={v > EVEN ? 'c-go' : v < EVEN ? 'c-stop' : 'muted'}>{v > EVEN ? 'earns' : v < EVEN ? 'loses' : 'breaks even'}</span>;
export const earned = (c) => Math.round(c.net / EVEN - c.spend);

/** Campaigns as they are, with what is already live and what waits to be published. */
export function useAds() {
  const s = useShop((x) => ({ live: x.adLive || {}, wait: x.adWait || {} }));
  return { list: ADS.campaigns.map((c) => ({ ...c, ...s.live[c.id], next: s.wait[c.id] })), wait: s.wait, n: Object.keys(s.wait).length };
}
export const stage = (app, c, patch) => app.store.set((s) => {
  const w = { ...s.adWait }; const base = { ...c, ...s.adLive?.[c.id] }; const x = { ...w[c.id], ...patch };
  Object.keys(x).forEach((k) => { if (x[k] === base[k]) delete x[k]; });
  if (Object.keys(x).length) w[c.id] = x; else delete w[c.id];
  return { adWait: w };
});
/** Money a day before and after. New money brings a little less than the old. */
export const effect = (c, x) => {
  const a = c.on ? c.day : 0; const b = (x.on ?? c.on) ? x.day ?? c.day : 0; const d = b - a;
  return { a, b, d, sales: Math.round((d * c.per * (d > 0 ? 0.82 : 1)) / 100) * 100 };
};
const sgn = (v) => `${v < 0 ? '−' : '+'}Rs ${fmt(v)}`;

export function StageBar() {
  const app = useApp(); const { n } = useAds();
  return n ? <div className="ad-bar"><span className="grow"><b>{n} {n === 1 ? 'change' : 'changes'}</b> not live yet</span><button type="button" className="lk" onClick={() => app.store.set({ adWait: {} })}>Drop</button><Btn kind="go" onClick={() => app.open(<Review />)}>Look and publish</Btn></div> : null;
}
function Review() {
  const app = useApp(); const { list } = useAds(); const l = list.filter((c) => c.next); const starts = l.some((c) => c.next.on === true && !c.on); const [ok, setOk] = useState(false); const [stamp, hit] = useStamp();
  const e = l.map((c) => effect(c, c.next)); const d = e.reduce((a, x) => a + x.d, 0); const sales = e.reduce((a, x) => a + x.sales, 0);
  const go = () => hit('Live', () => {
    const before = app.store.get().adLive || {}; const live = { ...before }; l.forEach((c) => { live[c.id] = { ...live[c.id], ...c.next }; });
    app.store.set({ adLive: live, adWait: {} }); app.close(); app.toast(`${l.length} ${l.length === 1 ? 'change is' : 'changes are'} live`, { undo: () => app.store.set({ adLive: before }) });
  });
  return (
    <Sheet title="Before it goes live" sub="You can undo it afterwards" foot={<Btn kind="go" full disabled={starts && !ok} onClick={go}>{starts && !ok ? 'Tick the line above first' : `Publish ${l.length} ${l.length === 1 ? 'change' : 'changes'}`}</Btn>}>
      {stamp}
      <div className="stack"><div className="ad-sum"><span><small>You spend</small><b>{sgn(d)}</b> a day</span><span><small>Sales you can expect</small><b>{sgn(sales)}</b> a day</span></div>
        <div className="card mk-plain">{l.map((c, i) => <div key={c.id} className="ad-rv"><Thumb p={prod(c.p)} size={44} /><span className="grow"><b>{c.name}</b><small>{c.next.on === false ? 'Stops' : c.next.on ? `Starts with Rs ${fmt(e[i].b)} a day` : `Rs ${fmt(c.day)} to Rs ${fmt(c.next.day)} a day`}</small>{c.next.day > c.day * 1.2 && <small className="c-wait">More than 20% at once. It learns again for about 3 days</small>}</span></div>)}</div>
        {starts && <div className="row g8 ad-tick"><Tick on={ok} set={setOk} label="This starts spending" /><span className="grow">This starts spending real money today.</span></div>}
        {!starts && d > 0 && <Note>New money brings about 18 of 100 less than the money you spend now. That is counted in.</Note>}</div>
    </Sheet>
  );
}
export const AdName = ({ c, size = 48, sub }) => <><span className="ad-th"><Thumb p={prod(c.p)} size={size} /><Channel k={c.ch} size={18} /></span><span className="grow"><b className="cut">{c.name}</b>{sub && <small>{sub}</small>}</span></>;
export const Done = ({ children }) => <span className="row g4 c-go b7"><Check size={18} strokeWidth={3} />{children}</span>;
