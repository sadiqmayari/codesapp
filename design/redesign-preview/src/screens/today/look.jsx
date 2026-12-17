/* The owner's first page for any day or month, and which cards stand on it. */
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Btn, Sheet, Toggle, useApp, useShop } from '../../kit/index.jsx';
import { F, TODAY } from '../../data/shop.js';
import { MONTHS, SALES } from '../../data/facts.js';
import { h24 } from './clock.js';
import { WhenSheet, sumDays, when } from '../ads/when.jsx';

export const useDay = () => useShop((s) => s.homeDay || 'today');
/* a usual day: the shape of last Wednesday */
const USUAL = F.today.hours.map(([l, , x]) => [h24(l), x]); const ALL = USUAL.reduce((a, [, x]) => a + x, 0);
const NOV = MONTHS[5][1]; const OCT = MONTHS[4][1]; const pct = (a, b) => Math.round((a / b - 1) * 100);
/** Everything the top card says about a period. */
export function daySales(id) {
  const w = when(id); const t = F.today;
  if (id === 'today') return { w, net: t.net, orders: t.orders, delta: t.delta, vs: 'last Wednesday at this hour', bars: t.hours.map(([l, v, x]) => ({ l: h24(l), v, w: x })), hi: 6, ticks: 3, was: 'last Wed', name: 'today', lines: [['Every order placed', t.gross, 'Before discounts, without delivery'], ['Discounts', -21300], ['Cancelled before shipping', -31420], ['Came back', -21000]] };
  if (id === 'last') { const p = F.pnl; return { w, net: p.net, orders: p.orders, delta: pct(NOV, OCT), vs: 'October', bars: [21, 23, 25, 31].map((k, i) => ({ l: ['1 to 7', '8 to 14', '15 to 21', '22 to 30'][i], v: (NOV * k) / 100 })), ticks: 1, name: 'in November', lines: [['Every order placed', p.gross, 'Before discounts, without delivery'], ['Discounts', p.disc], ['Cancelled or came back', p.returns]] }; }
  const sep = 3850000; const net = id === 'd90' ? sep + OCT + NOV + SALES.net : id === 'month' ? SALES.net : sumDays(SALES.days, w.r); const k = net / SALES.net; const part = (v) => -Math.round((-v * k) / 10) * 10; const d = [part(SALES.disc), part(SALES.cancel), part(SALES.back)];
  const x = { w, net, orders: Math.round(SALES.orders * k), name: { yesterday: 'yesterday', week: 'this week', lastweek: 'last week', month: 'in December', d90: 'in 90 days' }[id] || `on ${w.label}`, lines: [['Every order placed', net - d[0] - d[1] - d[2], 'Before discounts, without delivery'], ['Discounts', d[0]], ['Cancelled before shipping', d[1]], ['Came back', d[2]]] };
  if (id === 'd90') return { ...x, delta: 14, vs: 'the 90 days before', ticks: 1, bars: [['from 18 Sep', sep], ['Oct', OCT], ['Nov', NOV], ['Dec so far', SALES.net]].map(([l, v]) => ({ l, v })), hi: 2 };
  if (w.r[0] === w.r[1]) return { ...x, ...(id === 'yesterday' && { delta: pct(net, SALES.days[7]), vs: 'Tuesday last week' }), ticks: 3, bars: USUAL.map(([l, s]) => ({ l, v: (net * s) / ALL })), hi: 10 };
  const cmp = { week: [pct(net, sumDays(SALES.days, [7, 9])), 'the same days last week'], lastweek: [pct(net, 2410000), 'the week before'], month: [11, 'the same days in November'] }[id];
  return { ...x, ...(cmp && { delta: cmp[0], vs: cmp[1] }), bars: SALES.days.slice(w.r[0] - 1, w.r[1]).map((v, i) => ({ l: `${w.r[0] + i} Dec`, v })), hi: undefined };
}

/** The title of the page is the choice: Today, Yesterday, December … */
export function DayTitle({ name }) {
  const app = useApp(); const id = useDay(); const w = when(id);
  return <button type="button" className="td-day" aria-haspopup="dialog" onClick={() => app.open(<DaySheet id={id} />)}><h1>{id === 'today' ? name || 'Today' : w.label}<ChevronDown size={22} /></h1><span className="t-sm muted">{id === 'today' ? `${TODAY}, 12:40` : w.sub} · both shops</span></button>;
}
export function DaySheet({ id }) { const app = useApp(); return <WhenSheet value={id} onPick={(v) => app.store.set({ homeDay: v })} />; }

/* ------------------------------------------------------------ which cards */
const CARDS = [['todo', 'Waiting for you'], ['flow', 'Parcels'], ['cash', 'Cash with couriers'], ['target', 'Target of the month'], ['ads', 'Ads today'], ['team', 'Team']];
export const useDash = () => useShop((s) => s.dash || { hide: [], team: false });
export function LookSheet() {
  const app = useApp(); const now = useDash(); const [v, set] = useState(now); const same = v.team === now.team && [...v.hide].sort().join() === [...now.hide].sort().join(); const n = CARDS.length - v.hide.length;
  const save = () => { app.store.set({ dash: v }); app.close(); app.toast(v.team ? 'The managers see the same cards now' : 'Your first page is changed', { undo: () => app.store.set({ dash: now }) }); };
  return (
    <Sheet title="Choose what you see" sub="Sales always stand on top" flush foot={<Btn kind="ink" full disabled={same} onClick={save}>{same ? 'Nothing changed yet' : `Show ${n} ${n === 1 ? 'card' : 'cards'}`}</Btn>}>
      {CARDS.map(([k, t]) => <Toggle key={k} title={t} on={!v.hide.includes(k)} set={(on) => set({ ...v, hide: on ? v.hide.filter((x) => x !== k) : [...v.hide, k] })} />)}
      <div className="td-all"><Toggle title="For the whole team" sub="Every manager starts with these cards and can still change them" on={v.team} set={(team) => set({ ...v, team })} /></div>
    </Sheet>
  );
}
