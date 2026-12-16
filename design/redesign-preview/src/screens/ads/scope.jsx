/* Which days, against what, which shop. One line on the first ads page says all
   three, one sheet changes them. */
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Btn, Seg, Sheet, useApp } from '../../kit/index.jsx';
import { SHOPS } from '../../data/shop.js';
import { ADS } from '../../data/facts.js';
import { EVEN } from './parts.jsx';
import { WhenChips, ownOf, sumDays, when } from './when.jsx';

/* Spent and brought per day. They add up to the figures of the whole month. */
const part = (w, total) => { const t = w.reduce((a, x) => a + x, 0); return w.map((x) => (x / t) * total); };
const COST = [...part([98, 102, 100, 104, 93, 92, 97, 103, 102, 100, 99, 103, 102, 103, 102], ADS.spend - ADS.today), ADS.today];
const BACK = [2.6, 2.7, 2.5, 2.8, 2.4, 2.3, 2.4, 2.8, 2.8, 2.6, 2.7, 2.9, 2.7, 3, 3.1];
const SOLD = [...part(BACK.map((x, i) => x * COST[i]), ADS.net - ADS.today * ADS.perToday), ADS.today * ADS.perToday];
const FULL = { last: [1638000, 2.6, 2.4], d90: [4702000, 2.5, 2.3] };
const KIDS = ADS.campaigns.find((c) => c.id === 'c4');

export const scope0 = { days: 'month', vs: 'before', shop: 'all' };
/** Spent, brought, back per rupee and the same before, for one choice. */
export function scoped({ days, vs, shop }) {
  const w = when(days); const f = FULL[days]; let spend = f ? f[0] : sumDays(COST, w.r); let net = f ? f[0] * f[1] : sumDays(SOLD, w.r); let was = f ? f[2] : 2.6;
  if (!f && days !== 'month') { const n = w.r[1] - w.r[0] + 1; const b = days === 'week' ? [7, 9] : [Math.max(1, w.r[0] - n), w.r[0] - 1]; if (b[1] >= b[0]) was = sumDays(SOLD, b) / sumDays(COST, b); }
  const k = KIDS.spend / ADS.spend; const kn = KIDS.net / ADS.net;
  if (shop !== 'all') { const now = net / spend; spend *= shop === 'kids' ? k : 1 - k; net *= shop === 'kids' ? kn : 1 - kn; was *= net / spend / now; }
  if (vs === 'year') was *= 0.86;
  const per = +(net / spend).toFixed(1); return { w, spend, net, per, left: net / EVEN - spend, diff: vs === 'none' ? null : +(per - was).toFixed(1), vs: vs === 'year' ? 'last year' : w.was, times: spend / ADS.spend, lift: per / ADS.per };
}
export const shopName = (id) => SHOPS.find((s) => s.id === id).label;

function ScopeSheet({ v, onPick }) {
  const app = useApp(); const [x, set] = useState({ ...v, days: ownOf(v.days) ? 'own' : v.days }); const [own, setOwn] = useState(ownOf(v.days)); const ok = x.days !== 'own' || own?.[1];
  return (
    <Sheet title="What do you want to see?" foot={<Btn kind="ink" full disabled={!ok} onClick={() => { onPick({ ...x, days: x.days === 'own' ? own.join('-') : x.days }); app.close(); }}>{ok ? 'Show it' : own ? 'Tap the last day' : 'Tap the first day'}</Btn>}>
      <div className="stack"><div><span className="lbl">Days</span><WhenChips v={x.days} set={(days) => set({ ...x, days })} own={own} setOwn={setOwn} /></div>
        <div><span className="lbl">Against</span><Seg value={x.vs} onChange={(vs) => set({ ...x, vs })} items={[{ id: 'before', label: 'Days before' }, { id: 'year', label: 'Last year' }, { id: 'none', label: 'Nothing' }]} /></div>
        <div><span className="lbl">Shop</span><Seg value={x.shop} onChange={(shop) => set({ ...x, shop })} items={SHOPS.map((s) => ({ id: s.id, label: s.id === 'all' ? 'Both' : s.label }))} /></div></div>
    </Sheet>
  );
}
export function Scope({ v, set }) {
  const app = useApp();
  return <button type="button" className="ad-scope" aria-haspopup="dialog" onClick={() => app.open(<ScopeSheet v={v} onPick={set} />)}>{when(v.days).label}, {v.shop === 'all' ? 'both shops' : shopName(v.shop)}<ChevronDown size={17} /></button>;
}
