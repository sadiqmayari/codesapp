/* What was done on the money pages, kept while you move between them. The shared
   shop store only knows about the TCS statement, the rest lives here, one copy
   per running app. Starts again when the shop starts again. */
import { useEffect, useState } from 'react';
import { createStore, useApp, useShop } from '../../kit/index.jsx';
import { SHORT } from '../../data/facts.js';
import { NEWFILE, ODD, PAYOUTS, STATEMENTS } from './data.js';

const init = () => ({ applied: {}, added: [], books: {}, merged: {}, short: {}, moved: [], cases: {}, paid: {}, fix: {}, pick: {}, gone: {} });
const all = new WeakMap();
function storeFor(shop) {
  if (!all.has(shop)) {
    const m = createStore(init); let was = shop.get();
    shop.sub(() => { const n = shop.get(); if (n.orders !== was.orders && n.chats !== was.chats && n.requests !== was.requests) m.reset(); was = n; });
    all.set(shop, m);
  }
  return all.get(shop);
}
/** const { s, m, put } = useMoney();  put('short', id, value) */
export function useMoney() {
  const app = useApp(); const s = useShop(); const st = storeFor(app.store);
  const [, tick] = useState(0);
  useEffect(() => st.sub(() => tick((t) => t + 1)), [st]);
  return { s, m: st.get(), set: st.set, put: (k, id, v) => st.set((x) => ({ [k]: { ...x[k], [id]: v } })) };
}

/** Every statement as it stands now: new, applied or books. */
export function statementsNow(s, m) {
  return [...(m.added.length ? [NEWFILE] : []), ...STATEMENTS].filter((x) => !m.gone[x.id]).map((x) => {
    const applied = x.id === 'tcs' ? s.statement === 'applied' : m.applied[x.id];
    const base = x.st === 'new' && applied ? 'applied' : x.st;
    return { ...x, st: m.books[x.id] == null || base === 'new' ? base : m.books[x.id] ? 'books' : 'applied' };
  });
}
/** Short payments: the shared seven, plus what was sent here from a statement or a review. */
export function shortNow(s, m) {
  const o = ODD[0];
  const more = [...m.moved];
  if (s.statement === 'applied' && (m.pick[o.id] || 'ask') === 'ask') more.unshift({ id: o.id, courier: 'tcs', due: o.due, paid: o.paid, at: '11 Dec', who: o.who, city: o.city });
  const list = [...SHORT, ...more].map((x) => ({ ...x, miss: x.due - x.paid, st: m.short[x.id]?.st || 'open', why: m.short[x.id]?.why }));
  const open = list.filter((x) => x.st === 'open' || x.st === 'asked');
  return { list, open, total: open.reduce((a, x) => a + x.miss, 0) };
}
export const payoutsNow = (m) => PAYOUTS.map((x) => ({ ...x, st: m.books[x.id] == null ? x.st : m.books[x.id] ? 'books' : 'new' }));
