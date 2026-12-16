/* The signature of this area: every ad is drawn against one line, 1.9 back per
   rupee. Right of it you earn, left of it you pay. Changes are collected first
   and only go live together. */
import { useState } from 'react';
import { Check, CircleHelp, Download, Hash, MoreVertical } from 'lucide-react';
import { ActionSheet, Btn, Channel, IconBtn, KV, Note, PickSheet, Sheet, Thumb, Tick, fmt, short, useApp, useShop, useStamp } from '../../kit/index.jsx';
import { F, prod } from '../../data/shop.js';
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

/* Who sees an ad and what they see: [name, rupees of 100, back per rupee against the whole ad] */
const LAMP = { g: [['Everybody, 18 to 65', 62, 1.3 / 1.6], ['Saved the lamp page', 26, 2.6 / 1.6], ['Like home decor', 12, 1.1 / 1.6]], f: [['Lamp, studio', 78, 1.3 / 1.6], ['Lamp at night', 22, 2.6 / 1.6]] };
const USUAL = { g: [['Women, 22 to 45, big cities', 58, 1.04], ['People like your best customers', 30, 1.1], ['Were on the website', 12, 0.8]], f: [['The video', 64, 1.08], ['The picture', 36, 0.86]] };
export const inside = (c) => (c.id === 'c3' ? LAMP : USUAL);
export const RESULT = { order: 'An order', cart: 'In the basket', msg: 'A message' };
const RES1 = { order: 'order', cart: 'full basket', msg: 'message' };
export const goalLine = (x) => (x.goal === 'cost' ? `At most Rs ${fmt(x.amt)} for one ${RES1[x.result]}` : x.goal === 'back' ? `At least ${x.amt} back per rupee` : 'As many as possible');
export const endLine = (d) => (d === 'never' ? 'No end date' : `Ends on ${d} December`);
const start = (c) => ({ goal: 'max', amt: 0, result: c.chats ? 'msg' : 'order', end: 'never', g0: true, g1: true, g2: true, f0: true, f1: true });
/** Every waiting change of one ad, one sentence each. */
export function bits(c) {
  const x = c.next || {}; const y = { ...c, ...x }; const l = []; const I = inside(c);
  if (x.on === false) l.push('Stops'); else if (x.on) l.push(`Starts with Rs ${fmt(y.day)} a day`); else if (x.day) l.push(`Rs ${fmt(c.day)} to Rs ${fmt(x.day)} a day`);
  if (x.name) l.push(`New name: ${x.name}`); if (x.result) l.push(`Counts as a result: ${RESULT[x.result].toLowerCase()}`);
  if (x.goal || x.amt != null) l.push(`Goal: ${goalLine(y).toLowerCase().replace('rs ', 'Rs ')}`); if (x.end) l.push(endLine(x.end));
  I.g.forEach(([t], i) => x[`g${i}`] != null && l.push(`${x[`g${i}`] ? 'Shows it again to' : 'No longer shown to'}: ${t}`)); I.f.forEach(([t], i) => x[`f${i}`] != null && l.push(`${x[`f${i}`] ? 'Uses again' : 'No longer uses'}: ${t}`));
  return l;
}

/** The sales target of this month, as somebody set it on the forecast page. */
export const useTarget = () => useShop((s) => s.target || F.month.target);

/* How big numbers are written, the same on every ads page. */
export const STYLES = { short: { t: 'Short', s: '861k and 2.32m' }, full: { t: 'Every digit', s: '861,000 and 2,324,700' }, lakh: { t: 'Lakh and crore', s: '8.6 lakh and 23.2 lakh' } };
export function useNum() {
  const k = useShop((s) => s.numStyle || 'short');
  return (v) => { const a = Math.abs(v); return k === 'full' ? fmt(v) : k === 'lakh' ? (a >= 1e7 ? `${(a / 1e7).toFixed(2)} crore` : a >= 1e5 ? `${(a / 1e5).toFixed(1)} lakh` : fmt(v)) : short(v); };
}
function Counted() {
  return (
    <Sheet title="How is this counted?" foot={<Btn full to="attribution">Share the credit differently</Btn>}>
      <div className="stack"><KV rows={[['Ads cost', `Rs ${fmt(ADS.spend)}`], ['Sales from ads that customers kept', `Rs ${fmt(ADS.net)}`], ['Back for one rupee', <b key="b">{ADS.per}</b>]]} />
        <p><b>Why {EVEN} is the line.</b> Of Rs 100 you sell, Rs 53 stay with you after goods, delivery and fees. One rupee for ads needs Rs {EVEN} of sales to pay for itself.</p>
        <p><b>Which orders count.</b> The ones where the customer clicked an ad in the 7 days before. The last ad gets the order. Cancelled parcels and parcels that came back do not count.</p>
        <p><b>Why Ads Manager shows more.</b> Meta counts every order on the day it is placed, also the ones that come back, and people who only saw the ad.</p></div>
    </Sheet>
  );
}
/** The same three things in the menu of every ads page with many numbers. */
export function NumMenu({ file }) {
  const app = useApp(); const k = useShop((s) => s.numStyle || 'short');
  const style = () => app.open(<PickSheet title="How numbers are written" sub="On every ads page" value={k} options={Object.entries(STYLES).map(([id, x]) => ({ id, label: x.t, sub: x.s }))} onPick={(v) => { app.store.set({ numStyle: v }); app.close(); }} />);
  return <IconBtn icon={MoreVertical} label="More" onClick={() => app.open(<ActionSheet title="More" items={[{ label: 'How is this counted?', icon: CircleHelp, onClick: () => app.open(<Counted />) }, { label: 'How numbers are written', sub: `${STYLES[k].t}: ${STYLES[k].s}`, icon: Hash, onClick: style }, { label: 'Save as a file', sub: 'Opens in Excel', icon: Download, onClick: () => app.toast(`${file} saved as a CSV file`) }]} />)} />;
}

/** Campaigns as they are, with what is already live and what waits to be published. */
export function useAds() {
  const s = useShop((x) => ({ live: x.adLive || {}, wait: x.adWait || {} }));
  const list = ADS.campaigns.map((c) => ({ ...start(c), ...c, ...s.live[c.id], next: s.wait[c.id] }));
  return { list, wait: s.wait, n: list.reduce((a, c) => a + (c.next ? bits(c).length : 0), 0) };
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
  const app = useApp(); const { list, n } = useAds(); const l = list.filter((c) => c.next); const starts = l.some((c) => c.next.on === true && !c.on); const [ok, setOk] = useState(false); const [stamp, hit] = useStamp();
  const e = l.map((c) => effect(c, c.next)); const d = e.reduce((a, x) => a + x.d, 0); const sales = e.reduce((a, x) => a + x.sales, 0);
  const go = () => hit('Live', () => {
    const before = app.store.get().adLive || {}; const live = { ...before }; l.forEach((c) => { live[c.id] = { ...live[c.id], ...c.next }; });
    app.store.set({ adLive: live, adWait: {} }); app.close(); app.toast(`${n} ${n === 1 ? 'change is' : 'changes are'} live`, { undo: () => app.store.set({ adLive: before }) });
  });
  return (
    <Sheet title="Before it goes live" sub="You can undo it afterwards" foot={<Btn kind="go" full disabled={starts && !ok} onClick={go}>{starts && !ok ? 'Tick the line above first' : `Publish ${n} ${n === 1 ? 'change' : 'changes'}`}</Btn>}>
      {stamp}
      <div className="stack">{d !== 0 ? <div className="ad-sum"><span><small>You spend</small><b>{sgn(d)}</b> a day</span><span><small>Sales you can expect</small><b>{sgn(sales)}</b> a day</span></div> : <p className="muted">You spend the same as before.</p>}
        <div className="card mk-plain">{l.map((c) => <div key={c.id} className="ad-rv"><Thumb p={prod(c.p)} size={44} /><span className="grow"><b>{c.name}</b>{bits(c).map((t) => <small key={t}>{t}</small>)}{c.next.day > c.day * 1.2 && <small className="c-wait">More than 20% at once. It learns again for about 3 days</small>}</span></div>)}</div>
        {starts && <div className="row g8 ad-tick"><Tick on={ok} set={setOk} label="This starts spending" /><span className="grow">This starts spending real money today.</span></div>}
        {!starts && d > 0 && <Note>New money brings about 18 of 100 less than the money you spend now. That is counted in.</Note>}</div>
    </Sheet>
  );
}
export const AdName = ({ c, size = 48, sub }) => <><span className="ad-th"><Thumb p={prod(c.p)} size={size} /><Channel k={c.ch} size={18} /></span><span className="grow"><b className="cut">{c.name}</b>{sub && <small>{sub}</small>}</span></>;
export const Done = ({ children }) => <span className="row g4 c-go b7"><Check size={18} strokeWidth={3} />{children}</span>;
