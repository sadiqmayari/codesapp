/* What was done in the control room, kept while you move between its pages.
   One copy per running app, starts again when the sample shop starts again. */
import { useEffect, useState } from 'react';
import { createStore, useApp, useShop } from '../../kit/index.jsx';
import { AGENCIES, ASKS, BILLS, DOLLAR, EARNED, PLANS, SHOPS } from './data.js';

const init = () => ({
  st: {}, plan: {}, link: {}, more: {}, limit: {}, cap: {}, mods: {}, gone: {}, // shops
  paid: {}, plans: {}, extra: [], ask: {}, ag: {}, out: {}, // money
  ai: true, job: {}, liked: {}, letter: {}, wa: {}, post: {}, erased: {}, lab: {}, labcap: {},
  set: { full: 'warn', ai: 'claude', tier: 'fast', colour: 'device' },
});
const all = new WeakMap();
function storeFor(shop) {
  if (!all.has(shop)) {
    const m = createStore(init); let was = shop.get();
    shop.sub(() => { const n = shop.get(); if (n.orders !== was.orders && n.chats !== was.chats && n.requests !== was.requests) m.reset(); was = n; });
    all.set(shop, m);
  }
  return all.get(shop);
}
/** const { m, put, set } = useAdm();  put('paid', billNo, 1) */
export function useAdm() {
  const app = useApp(); useShop(); const st = storeFor(app.store);
  const [, tick] = useState(0);
  useEffect(() => st.sub(() => tick((t) => t + 1)), [st]);
  return { m: st.get(), set: st.set, put: (k, id, v) => st.set((x) => ({ [k]: { ...x[k], [id]: v } })) };
}

export const plansNow = (m) => [...Object.values(PLANS), ...m.extra].map((p) => ({ ...p, ...m.plans[p.id] }));
export const planOf = (m, id) => plansNow(m).find((p) => p.id === id);
export const billsNow = (m) => BILLS.map((b) => (m.paid[b.no] ? { ...b, st: 'paid', paid: 16 } : b));

const WORD = { contacts: 'Contacts', people: 'People', templates: 'Templates' };
function worryOf(m, s, late, use) {
  if (s.st === 'wait') return s.mail ? { t: 'Waits for your yes', tone: 'move', n: 4 } : { t: 'Email not confirmed', tone: 'wait', n: 4 };
  if (s.st === 'paused') return { t: late ? 'Paused, bill not paid' : 'Paused by you', tone: 'stop', n: 5 };
  if (s.stop) return m.link[s.id] ? { t: 'Link sent, still silent', tone: 'wait', n: 1 } : { t: 'No WhatsApp since 09:38', tone: 'stop', n: 1 };
  if (s.id === 'olive' && m.ai && !m.link.olive) return { t: 'AI costs 16 times more', tone: 'stop', n: 2 };
  if (late) return m.more[s.id] ? { t: `Bill late, has until ${m.more[s.id]} Dec`, tone: 'wait', n: 7 } : { t: `Bill ${late.days} days late`, tone: 'wait', n: 3 };
  if (use[0].p >= 100) return { t: `${WORD[use[0].k]} full`, tone: 'wait', n: 6 };
  return use[0].p >= 95 ? { t: `${WORD[use[0].k]} nearly full`, tone: 'wait', n: 6 } : null;
}
/** Shops as they stand now: state, plan and limits after what you did. */
export const shopsNow = (m) => SHOPS.filter((s) => !m.gone[s.id]).map((raw) => {
  const s = { ...raw, st: m.st[raw.id] || raw.st }; const plan = planOf(m, m.plan[s.id] || s.plan); const own = m.limit[s.id] || {};
  const use = ['contacts', 'people', 'templates'].map((k) => { const max = own[k] || plan[k]; return { k, word: WORD[k], v: s[k], max, p: Math.round((s[k] / max) * 100), own: !!own[k] }; }).sort((a, b) => b.p - a.p);
  const late = billsNow(m).find((b) => b.shop === s.id && b.st === 'late'); const cap = m.cap[s.id] || s.ai[2];
  return { ...s, planId: plan.id, plan: plan.name, pay: plan.price, payCur: plan.cur, use, cap, late, worry: worryOf(m, s, late, use), ag: s.id in m.ag ? m.ag[s.id] : s.who };
});
export const income = (shops) => shops.filter((s) => s.st === 'live').reduce((a, s) => ({ ...a, [s.payCur]: a[s.payCur] + s.pay }), { Rs: 0, $: 0 });
export const together = (o) => (o.Rs || 0) + (o.$ || 0) * DOLLAR;
export const asksNow = (m) => ASKS.filter((a) => !m.ask[a.id]);
export const agenciesNow = (m) => AGENCIES.map((a) => ({ ...a, st: m.ag[`#${a.id}`] || a.st, pct: m.ag[`%${a.id}`] || a.pct }));
export const earnedNow = (m) => EARNED.map((e) => ({ ...e, v: Math.round((e.bill * AGENCIES.find((a) => a.id === e.ag).pct) / 100), out: e.out || m.out[e.id] }));
/** How many things only wait for a yes, per page. */
export const yes = (m) => ({
  shops: shopsNow(m).filter((s) => s.st === 'wait').length, asks: asksNow(m).length, ags: agenciesNow(m).filter((a) => a.st === 'new').length,
  letters: 5 - Object.values(m.letter).filter(Boolean).length, posts: 3 - Object.values(m.post).filter(Boolean).length,
});
