/* Stock is time: everything here answers "until when does it last?".
   Day 0 is Wednesday 16 December 2026. */
import { useShop } from '../../kit/index.jsx';
import { PRODUCTS, addProduct, prod } from '../../data/shop.js';
import { PACE, SUPPLIERS } from '../../data/facts.js';

const WD = ['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue'];
export const dayName = (n) => { const d = Math.floor(n); return d <= 0 ? 'today' : d === 1 ? 'tomorrow' : d < 7 ? WD[d % 7] : 16 + d <= 31 ? `${16 + d} Dec` : d <= 46 ? `${d - 15} Jan` : `${d - 46} Feb`; };

/** Orders at suppliers. `in` = days until it arrives, minus = it should be here. */
export const POS = [
  { id: '1042', sup: 'hala', st: 'here', items: [['mug', 120, 420]], ask: 'Sat 28 Nov', say: 'Arrived today 11:10', in: 0, paid: 25000, freight: 1800 },
  { id: '1039', sup: 'loom', st: 'way', items: [['kurta', 60, 1240], ['throw', 40, 1520]], ask: 'Sun 29 Nov', say: 'Promised for Monday', late: 2, in: 6, paid: 60000, freight: 2400 },
  { id: '1044', sup: 'small', st: 'way', items: [['tote', 80, 480], ['blocks', 40, 1080]], ask: 'Wed 9 Dec', say: 'On the road', in: 2, paid: 0, freight: 900 },
  { id: '1046', sup: 'sindh', st: 'asked', items: [['shawl', 150, 890]], ask: 'Tue 15 Dec', say: 'They said yes', in: 12, paid: 0, freight: 2200 },
  { id: '1031', sup: 'sindh', st: 'done', items: [['cushion', 200, 310], ['shawl', 100, 890]], ask: 'Mon 16 Nov', say: 'Arrived 30 Nov, all good', paid: 151000, freight: 2000 },
  { id: '1028', sup: 'small', st: 'done', items: [['soap', 250, 240], ['candle', 60, 460]], ask: 'Wed 11 Nov', say: 'Arrived 19 Nov, 4 candles broken', paid: 87600, freight: 800 },
];
/* `days` is what they promise, `takes` is what the last deliveries really took. Every plan counts with `takes`. */
const TAKES = { sindh: 13, hala: 18, loom: 21, brass: 20, small: 8 };
export const SUPS = SUPPLIERS.map((s) => ({ ...s, takes: TAKES[s.id] }));
export const supplier = (id) => SUPS.find((s) => s.id === id);
export const maker = (p) => SUPS.find((s) => s.makes.includes(p)) || SUPS.find((s) => s.id === 'loom');
/** All orders at suppliers, the ones sent just now first. */
export const allPos = (s) => [...(s.po || []), ...POS];
export const addPos = (app, list) => put(app, (s) => { const n = 1047 + (s.po || []).length; return { po: [...list.map((o, i) => ({ id: String(n + i), st: 'asked', ask: 'today', say: 'Sent on WhatsApp just now', in: supplier(o.sup).takes, paid: 0, freight: 0, fresh: true, ...o })).reverse(), ...(s.po || [])] }; });
export const dropPo = (app, id) => put(app, (s) => ({ po: (s.po || []).filter((o) => o.id !== id) }));
/** A new product: for sale at once, first in the list. */
export const addNew = (app, x) => { const id = `new${PRODUCTS.filter((p) => p.isNew).length + 1}`; addProduct({ ...x, id }); put(app, (s) => ({ added: [id, ...(s.added || [])], link: { ...s.link, [id]: x.both } })); return id; };
export const poSum = (o) => o.items.reduce((a, [, n, c]) => a + n * c, 0) + o.freight;
export const poPieces = (o) => o.items.reduce((a, [, n]) => a + n, 0);
const coming = (id, s) => { const l = allPos(s).flatMap((o) => (o.st === 'done' || s.got?.[o.id] ? [] : o.items.filter(([p]) => p === id).map(([, n]) => ({ n, in: o.in, po: o.id, st: o.st })))).sort((a, b) => a.in - b.in); return l[0] && { ...l[0], sum: l.reduce((a, x) => a + x.n, 0) }; };

export const LATE_PAY = 15;
/* What the shops show. Both sell from one shelf, so there is one number. */
export const SHOPS = { lane: 'Meher Lane', kids: 'Meher Kids' };
export const other = (x) => (x === 'kids' ? 'lane' : 'kids');
export const STATUS = [['on', 'On sale', 'Everybody can find it'], ['link', 'Only with the link', 'Not in the shop, open for people with the link'], ['draft', 'Draft', 'Nobody sees it yet'], ['off', 'Archived', 'Out of the shop. Its history stays']];
export const CATS = ['Home', 'Clothes', 'Kids', 'Bath'];
const CAT = { shawl: 'Clothes', kurta: 'Clothes', tote: 'Clothes', wallet: 'Clothes', pyjama: 'Kids', blocks: 'Kids', soap: 'Bath' };
const BOTH = ['candle', 'soap', 'mug'];
export const DISAGREE = { p: 'candle', lane: 58, kids: 52 };
const inShops = (p, s) => [p.shop, ...((s.link?.[p.id] ?? BOTH.includes(p.id)) ? [other(p.shop)] : [])].map((id) => ({ id, st: s.status?.[`${p.id}:${id}`] || 'on', push: s.push?.[`${p.id}:${id}`] || (p.id === 'blocks' ? 'no' : 'ok') }));
const build = (p, s) => {
  const on = s.on?.[p.id] ?? p.on; const ready = on - p.held; const pace = PACE[p.id] || 0; const next = coming(p.id, s);
  const days = pace ? Math.max(0, ready / pace) : 99; const gap = next && next.in > days ? next.in - days : 0;
  return { ...p, cat: s.cat?.[p.id] || CAT[p.id] || (p.isNew ? 'Clothes' : 'Home'), shops: inShops(p, s), on, ready, pace, days, next, gap, until: p.isNew ? 'Just added' : ready <= 0 ? 'Sold out' : days < 1 ? 'Gone today' : `Until ${dayName(days)}`, sup: maker(p.id), tone: p.isNew ? '' : ready <= 0 ? 'stop' : days < 5 ? 'wait' : '' };
};
/** Live view of every product. Changes made on one page show on all of them. */
export function useStock() {
  const s = useShop((x) => x.stk || {});
  return PRODUCTS.map((p) => build(p, s));
}
export const useItem = (id) => { const l = useStock(); return l.find((p) => p.id === id) || l.find((p) => p.id === 'tote'); };
const put = (app, fn) => app.store.set((s) => ({ stk: { ...s.stk, ...fn(s.stk || {}) } }));
export const setIn = (app, k, id, v) => put(app, (s) => ({ [k]: { ...s[k], [id]: v } }));
export const setManyIn = (app, k, ids, v) => put(app, (s) => ({ [k]: { ...s[k], ...Object.fromEntries(ids.map((i) => [i, v])) } }));
export const putBack = (app, was) => app.store.set({ stk: was });
/** The new number leaves for the shops: first on its way, a moment later there. */
const send = (app, keys) => { const all = (v) => put(app, (s) => ({ push: { ...s.push, ...Object.fromEntries(keys.map((k) => [k, v])) } })); all('wait'); setTimeout(() => all('ok'), app.still ? 0 : 1600); };
export const resend = (app, id, shop) => send(app, [`${id}:${shop}`]);
export const setMany = (app, nums) => { put(app, (s) => ({ on: { ...s.on, ...nums } })); send(app, Object.keys(nums).flatMap((id) => [`${id}:lane`, `${id}:kids`])); };
export const setOn = (app, id, v) => setMany(app, { [id]: v });
export const agree = (app, id, n, yes) => { put(app, () => ({ agreed: yes })); setOn(app, id, n); };

/** A set: no shelf of its own, the parts decide how many there are. */
export const KIT = { id: 'gift', title: 'Winter gift set', variant: 'In a box', art: 'box', c: ['#8A3F3C', '#EFD9C3'], price: 2990, shop: 'lane', sku: 'ML-SET-WIN' };
export function useKit() {
  const s = useShop((x) => x.stk || {}); const parts = s.kit || { candle: 1, soap: 1, mug: 1 };
  const rows = PRODUCTS.filter((p) => parts[p.id]).map((p) => build(p, s)).map((p) => ({ ...p, q: parts[p.id], can: Math.floor(Math.max(0, p.ready) / parts[p.id]) })); const limit = rows.reduce((a, p) => (p.can < a.can ? p : a), rows[0]);
  const sum = (k) => rows.reduce((a, p) => a + p[k] * p.q, 0);
  return { ...KIT, parts, rows, limit, can: limit.can, ready: limit.can, on: limit.can, cost: sum('cost'), single: sum('price'), shops: inShops(KIT, s) };
}
export const gotPo = (app, id, came, marks = {}) => app.store.set((s) => ({ stk: { ...s.stk, marks: { ...s.stk?.marks, ...marks }, got: { ...s.stk?.got, [id]: true }, on: { ...s.stk?.on, ...Object.fromEntries(came.map(([p, n]) => [p, (s.stk?.on?.[p] ?? prod(p).on) + n])) } } }));

/** Needs ordering now: what is here and on the way ends before a new delivery could come. */
export const toOrder = (list) => list.filter((p) => p.pace && (Math.max(0, p.ready) + (p.next?.sum || 0)) / p.pace < p.sup.takes + 3)
  .map((p) => ({ ...p, want: Math.max(10, Math.round((p.pace * (p.sup.takes + 21) - p.ready - (p.next?.sum || 0)) / 10) * 10) }));
export const worth = (list) => list.reduce((a, p) => a + p.on * p.cost, 0);

/** Cost layers, oldest first. The last delivery is what the product costs now. */
export const layers = (p) => (p.isNew ? [{ n: p.on, c: p.cost, at: 'today' }] : p.on < 20 ? [{ n: p.on, c: p.cost, at: '19 Nov' }] : [{ n: Math.round(p.on * 0.3), c: Math.round((p.cost * 0.94) / 10) * 10, at: '2 Nov' }, { n: p.on - Math.round(p.on * 0.3), c: p.cost, at: '30 Nov' }]).filter((x) => x.n > 0);

/* Newest first. `left` is the number on the shelf after the line. */
export const LOG = [
  { id: 3, p: 'throw', d: 1, t: 'Came back in #61372, good again', who: 'Adeel', at: '11:48', day: 'Today', k: 'back' },
  { id: 1, p: 'mug', d: -1, t: 'Packed into #61612', who: 'Tariq', at: '11:20', day: 'Today', k: 'sold' },
  { id: 2, p: 'shawl', d: -1, t: 'Packed into #61612', who: 'Tariq', at: '11:20', day: 'Today', k: 'sold' },
  { id: 5, p: 'cushion', d: -4, t: 'Packed into #61607', who: 'Shazia', at: '10:52', day: 'Today', k: 'sold' },
  { id: 4, p: 'candle', d: -1, t: 'Broken on the shelf', who: 'Usman', at: '10:20', day: 'Today', k: 'lost' },
  { id: 6, p: 'tote', d: -2, t: 'Packed into #61571, the last two', who: 'Tariq', at: '17:40', day: 'Yesterday', k: 'sold' },
  { id: 7, p: 'kurta', d: -6, t: 'Sent to the Gulshan shop', who: 'Adeel', at: '16:05', day: 'Yesterday', k: 'move' },
  { id: 8, p: 'mug', d: -3, t: 'Counted: 3 fewer than written', who: 'Shazia', at: '13:30', day: 'Yesterday', k: 'count' },
  { id: 9, p: 'blocks', d: -1, t: 'Free for Areej K. (PR)', who: 'Zoya', at: '11:12', day: 'Yesterday', k: 'lost' },
  { id: 10, p: 'shawl', d: 100, t: 'Arrived from Sindh Block Printers', who: 'Adeel', at: '15:20', day: 'Mon 30 Nov', k: 'in' },
  { id: 11, p: 'cushion', d: 200, t: 'Arrived from Sindh Block Printers', who: 'Adeel', at: '15:20', day: 'Mon 30 Nov', k: 'in' },
];
/** Adds the balance after each line, counting back from today's number. */
export const ledger = (list) => { const on = Object.fromEntries(list.map((p) => [p.id, p.on])); return LOG.map((x) => { const left = on[x.p]; on[x.p] -= x.d; return { ...x, left }; }); };
export const COUNTS = [
  { id: 'c1', t: 'Shelf C', by: 'Shazia', at: 'Started 11:50', done: 3, of: 4, st: 'run', shelf: 'C' },
  { id: 'c2', t: 'New for winter', by: 'Usman', at: 'First count, 3 products', done: 0, of: 3, st: 'first' },
  { id: 'c3', t: 'Shelves A and B', by: 'Tariq', at: 'Tue 15 Dec', st: 'done', miss: -5, rs: -3290 },
  { id: 'c4', t: 'Whole shop', by: 'Adeel and 2 more', at: 'Mon 30 Nov', st: 'done', miss: -11, rs: -7840 },
  { id: 'c5', t: 'The 5 that sell most', by: 'Shazia', at: 'Sun 15 Nov', st: 'done', miss: 2, rs: 1330 },
];
