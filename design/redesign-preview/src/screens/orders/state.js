/* What the orders board remembers between its pages: the filter, the saved
   views, when the couriers and the shop were last asked. */
import { CITY, COURIERS, act } from '../../data/shop.js';
import { fmt } from '../../kit/index.jsx';

export const NOF = { show: 'open', day: 'any', courier: null, pay: null, city: null, min: 0 };
const START = {
  f: NOF, shop: 'all', sort: 'new', down: false,
  views: [{ ...NOF, city: 'KHI', min: 5000 }, { ...NOF, day: 'old' }],
  sync: { news: { at: 'Today 12:30' }, miss: { at: 'Today 06:00' }, old: { at: '1 November' } },
};
export const ord = (s) => ({ ...START, ...s.ord });
export const setOrd = (store, x) => store.set((s) => ({ ord: { ...ord(s), ...(typeof x === 'function' ? x(ord(s)) : x) } }));

/** How long ago, in hours. "6 min", "3 h", "2 days", "now". */
const hours = (o) => { const n = parseInt(o.age, 10) || 0; return /day/.test(o.age) ? n * 24 : /min|now/.test(o.age) ? n / 60 : n; };
const days = (o) => Math.floor(hours(o) / 24);
export const DAYS = [['any', 'Any day'], ['t', 'Today'], ['y', 'Yesterday'], ['w', 'This week'], ['old', 'Over a day ago']];
export const PAYS = [['cod', 'Cash on delivery'], ['adv', 'Part paid'], ['paid', 'Paid']];
export const fits = (o, f) => {
  const d = days(o);
  return (!f.courier || o.courier === f.courier) && (!f.pay || o.mode === f.pay) && (!f.city || o.city === f.city) && o.total >= f.min
    && (f.day === 'any' || (f.day === 't' && d < 1) || (f.day === 'y' && d === 1) || (f.day === 'w' && d < 3) || (f.day === 'old' && d >= 1) || f.day === 16 - d);
};
/** The filter as a sentence: "Karachi, over Rs 5,000". Empty when nothing is set. */
export const say = (f) => {
  const t = [f.city && CITY[f.city], f.min && `over Rs ${fmt(f.min)}`, f.courier && COURIERS[f.courier].name, f.pay && PAYS.find((x) => x[0] === f.pay)[1].toLowerCase(), f.day !== 'any' && (DAYS.find((x) => x[0] === f.day)?.[1].toLowerCase() || `${f.day} December`)].filter(Boolean).join(', ');
  return t && t[0].toUpperCase() + t.slice(1);
};
export const SORT = { new: (a, b) => hours(a) - hours(b), old: (a, b) => hours(b) - hours(a), high: (a, b) => b.total - a.total };

/** Out of the way: finished or called off, newest first. */
export const past = (s) => [...s.orders.filter((o) => o.lane === 'archived' || o.lane === 'cancelled'), ...s.past];
export const pastN = (s, k) => past(s).filter((o) => o.lane === k).length + s.more[k];
export const putAway = (store, o) => act.move(store, o.id, 'archived', { was: o.lane, when: 'Just now', say: o.scan || o.say || 'Put away by you' });
export const bringBack = (store, o) => store.set((s) => {
  const back = { ...o, lane: o.was || 'done', scan: o.was ? o.scan : o.say, was: undefined, when: undefined };
  return s.orders.some((x) => x.id === o.id) ? { orders: s.orders.map((x) => (x.id === o.id ? back : x)) } : { orders: [back, ...s.orders], past: s.past.filter((x) => x.id !== o.id) };
});

/** Moves many at once and returns the way back. `rest` = unlisted ones that go along. */
export const moveMany = (store, list, from, to, patch, rest = 0) => {
  const { orders, more, stuck } = store.get(); const ids = list.map((o) => o.id);
  store.set((s) => ({
    orders: s.orders.map((o) => (ids.includes(o.id) ? { ...o, lane: to, ...patch(o) } : o)),
    more: rest ? { ...s.more, [from]: s.more[from] - rest, [to]: (s.more[to] || 0) + rest } : s.more,
  }));
  return () => store.set({ orders, more, stuck });
};

/* M&P is not here: its password expired, so nothing new goes with it. */
const SHARE = { leopards: 0.41, tcs: 0.31, postex: 0.21, trax: 0.07 };
/** n parcels, each with the best courier for its city. */
export const shareOut = (n) => {
  let left = n;
  return Object.entries(SHARE).map(([k, v], i, a) => { const x = i === a.length - 1 ? left : Math.min(left, Math.round(n * v)); left -= x; return [k, x]; }).filter((x) => x[1] > 0);
};
/** Unlisted parcels without a sheet, per courier. Follows every booking and cancelled booking. */
export const unlisted = (s) => {
  const w = { ...s.wait }; let d = s.more.dispatch - Object.values(w).reduce((a, x) => a + x, 0);
  if (d > 0) shareOut(d).forEach(([k, x]) => { w[k] = (w[k] || 0) + x; });
  Object.keys(w).forEach((k) => { if (d < 0) { const x = Math.min(w[k], -d); w[k] -= x; d += x; } });
  return w;
};
export const waitBy = (s) => { const w = unlisted(s); return [...Object.keys(SHARE), 'mnp'].map((k) => [k, (w[k] || 0) + s.orders.filter((o) => o.lane === 'dispatch' && o.courier === k).length]).filter((x) => x[1] > 0); };
/** The colleague who has an order open. Never shown as yourself. */
export const holder = (app, o) => ((o?.lock || 'Bilal') === app.me.who ? 'Saad' : o?.lock || 'Bilal');
