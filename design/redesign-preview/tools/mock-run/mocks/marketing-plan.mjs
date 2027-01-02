// Marketing plan, invented shop: three finished months, the fourth running… shown on last year so months exist.
const now = new Date();
const CUR = now.toISOString().slice(0, 7);
const W = { sales: 0.4, reach: 0.15, content: 0.15, ratio: 0.1, budget: 0.1, learning: 0.1 };
const TOL = { sales: 0.1, reach: 0.15, content: 0.15, ratio: 0.1, budget: 0.1, learning: 0.15 };
const res = (a, t) => (a == null ? null : a >= 1 - t ? 'hit' : a >= 1 - t - 0.15 ? 'close' : 'miss');
const BR = [{ id: 1, name: 'Lumi Gummies' }, { id: 2, name: 'Meher Lane' }];
const hist = [1.02, 0.94, 0.81, 0.97, 0.7, 1.05, 0.88, 0.92, 1.01, 0.79, 1.1, 0.83];
// Calendar: a full invented year, one campaign opened with everything filled in.
const Y = now.getUTCFullYear();
const today = now.toISOString().slice(0, 10);
const shift = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const ev = (id, type, title, from, to, o = {}) => ({ id, brandId: 0, type, title, from: `${Y}-${from}`, to: `${Y}-${to}`, datesOpen: false, quiet: false, offer: null, brief: null, uplift: null, productKeys: [], ...o });
const EV = [
  { ...ev(1, 'sale', 'New Year Sale', '01-01', '01-07', { offer: 'Up to 25% off, one week', brief: 'Start the year with better sleep.\nLead with the sleep gummies.', uplift: 0.4, brandId: 1, productKeys: ['P1', 'P2'] }), from: shift(-1), to: shift(5) },
  ev(2, 'campaign', 'Back to School 2.0', '01-11', '01-17', { datesOpen: true }), ev(3, 'campaign', 'Ramadan Bundles', '02-08', '02-14', { datesOpen: true }), ev(4, 'gift', 'Eidi Campaign', '03-06', '03-12'),
  ev(5, 'macro', 'Kids vitamin launch', '03-15', '03-21', { datesOpen: true, brandId: 1 }), ev(6, 'sale', 'Pakistan Day Sale', '03-23', '03-23', { offer: 'One day, 23% off' }), ev(7, 'sale', 'Azadi Sale', '08-12', '08-14'), ev(8, 'sale', '11.11', '11-01', '11-14'),
];
const OCC = [['ramadan', 'Ramadan', '02-09', '03-09', 1], ['eid', 'Eid ul Fitr', '03-10', '03-12', 1], ['pkday', 'Pakistan Day', '03-23', '03-23'], ['ashura', 'Ashura', '06-15', '06-16', 1, 1], ['ny', 'New Year', '01-01', '01-01'], ['kash', 'Kashmir Day', '02-05', '02-05', 0, 1], ['ind', 'Independence Day', '08-14', '08-14']]
  .map(([k, title, a, b, moon, quiet]) => ({ key: `${Y}:${k}`, title, type: 'public', from: `${Y}-${a}`, to: `${Y}-${b}`, moon: !!moon, quiet: !!quiet, hidden: false, changed: false }));
function review(money, week) {
  const g = (brandId, name, expected, actual, parts) => ({ brandId, name, basis: 'gross', expected: money ? expected : 1, actual: money ? actual : actual / expected, gap: money ? actual - expected : 0, parts: parts.map(([key, v]) => ({ key, value: money ? v : v / expected })) });
  const a = (v) => (money ? v : null);
  return {
    at: now.toISOString(), today, month: today.slice(0, 7), running: true, currency: 'PKR', seesMoney: money, week: { from: shift(-8), to: shift(-2) },
    summary: 'This month is at 84% of where it should be by now. The main reason: fewer orders than planned. 4 things need attention.', score: null,
    gaps: [g(0, 'All brands', 21.4e6, 18.0e6, [['orders', -3.9e6], ['aov', 0.5e6]]), g(1, 'Lumi Gummies', 18.8e6, 15.1e6, [['orders', -4.0e6], ['aov', 0.3e6]]), g(2, 'Meher Lane', 2.6e6, 2.9e6, [['orders', 0.1e6], ['aov', 0.2e6]])],
    numbers: { sales: money ? 8.6e6 : 0, salesWas: money ? 9.4e6 : 0, orders: 2068, ordersWas: 2241, newCustomers: 1516, newCustomersWas: 1372, ads: money ? 3.1e6 : 0, adsWas: money ? 2.9e6 : 0 },
    reasons: [
      { key: 'gap:1', tone: 'bad', text: 'Lumi Gummies is 20% behind the daily pace, mostly fewer orders than planned.', amount: a(-3.7e6), links: [{ label: 'Targets', href: '/marketing-plan?tab=targets' }] },
      { key: 'stock:P1', tone: 'bad', text: 'Sleep gummies: 410 in stock, 1,140 still to sell this month.', amount: null, links: [{ label: 'Reorder', href: '/inventory/reorder' }] },
      { key: 'product:P1', tone: 'warn', text: 'Sleep gummies: 412 sold, 560 due by now.', amount: null, links: [{ label: 'Targets', href: '/marketing-plan?tab=targets' }, { label: 'Message "Bought Sleep gummies"', href: '/broadcasts/new?segment=4' }] },
      { key: 'event:2', tone: 'warn', text: 'Back to School 2.0 starts in 5 days. Brief: not written yet. Content: no content linked.', amount: null, links: [{ label: 'Campaign', href: '/marketing-plan?event=2' }] },
      ...(money ? [{ key: 'opp:cut', tone: 'info', text: 'Cut “Spring video, broad”.', amount: 210000, links: [{ label: 'Growth', href: '/growth' }] }] : []),
    ],
    next: [{ id: 1, title: 'New Year Sale', from: shift(-1), to: shift(5), inDays: -1 }, { id: 2, title: 'Back to School 2.0', from: shift(5), to: shift(11), inDays: 5 }],
    rivals: [{ name: 'Nurture Foods', title: 'Advertising up to 30% off' }], past: [shift(-4), shift(-11)], stored: week || null,
  };
}
function calendar(p, u, money) {
  if (p === '') return { year: Number(u.searchParams.get('year')) || Y, today, brands: BR, canEdit: money, events: EV, occasions: OCC, notes: Array.from({ length: 12 }, (_, i) => ({ month: `${Y}-${String(i + 1).padStart(2, '0')}`, note: 'Wedding season and New Year health goals. Cold, flu and dry skin.', own: false })) };
  if (p === '/month') return { month: u.searchParams.get('month'), daysOff: [{ day: shift(3), title: 'Stock day' }], items: [{ kind: 'content', id: 1, day: shift(1), title: 'Sleep reel, first cut', status: 'approved', brandId: 1 }, { kind: 'broadcast', id: 2, day: today, title: 'New year offer to repeat buyers', status: 'scheduled', brandId: null }, { kind: 'social_post', id: 3, day: shift(2), title: 'Three habits for better sleep', status: 'scheduled', brandId: null }] };
  if (p === '/day') return { quiet: u.searchParams.get('date').endsWith('5') ? ['Kashmir Day'] : [], campaigns: [{ id: 1, title: 'New Year Sale' }] };
  if (p.endsWith('/suggestions')) return [{ kind: 'post', ref: '9', name: 'Your new year starts tonight', why: 'Posted on these days' }, { kind: 'pr', ref: '2', name: 'New year creators', why: 'Same name' }];
  const e = EV.find((x) => x.id === Number(p.split('/')[2]));
  if (!e) return undefined;
  if (e.id !== 1) return { ...e, canEdit: money, currency: 'PKR', products: [], content: null, stock: null, links: [], result: null, upliftSeen: null, steps: [['plan', e.datesOpen ? 'warn' : 'done', e.datesOpen ? 'The days are not fixed yet' : '7 days'], ['brief', 'todo', 'Not written yet'], ['content', 'todo', 'No content linked'], ['stock', 'todo', 'Not known'], ['live', 'todo', 'Starts in 9 days'], ['result', 'todo', 'After the last day']].map(([key, state, text]) => ({ key, state, text })) };
  return {
    ...e, canEdit: money, currency: 'PKR', products: [{ key: 'P1', title: 'Sleep gummies' }, { key: 'P2', title: 'Calm gummies' }], content: { ready: 6, total: 8 },
    stock: [{ title: 'Sleep gummies', ready: 410, incoming: 1200, days: 4, short: true }, { title: 'Calm gummies', ready: 1900, incoming: 0, days: 31, short: false }],
    links: [{ id: 1, kind: 'ad_campaign', ref: 'c1', name: 'New Year Sale, sleep', state: 'Running', href: '/growth/campaigns' }, { id: 2, kind: 'content', ref: '7', name: 'New Year Sale', state: 'Content folder', href: '/content' }, { id: 3, kind: 'broadcast', ref: '2', name: 'New year offer to repeat buyers', state: 'scheduled', href: '/broadcasts' }],
    result: { days: 2, over: false, prev: { from: shift(-3), to: shift(-2) }, orders: 212, ordersWas: 148, units: 318, unitsWas: 201, newCustomers: 96, newCustomersWas: 101, salesChange: 0.38, sales: money ? 1_480_000 : null, salesWas: money ? 1_070_000 : null, ads: { spend: money ? 310_000 : null, orders: 88, sales: money ? 602_000 : null } }, upliftSeen: null,
    steps: [['plan', 'done', '7 days'], ['brief', 'done', 'Written'], ['content', 'warn', '6 of 8 approved'], ['stock', 'warn', 'Sleep gummies: 4 of 7 days'], ['live', 'done', 'Running'], ['result', 'todo', 'After the last day']].map(([key, state, text]) => ({ key, state, text })),
  };
}
export default (u, ctx) => {
  const p = u.pathname.replace(/^\/api/, '');
  const money = ['owner', 'admin', 'marketer'].includes(ctx.role);
  if (p === '/marketing-plan/brands') return BR;
  if (p === '/marketing-plan/reach') return { connected: true, rows: [{ pageId: 1, name: '@lumigummies', platform: 'instagram', reach: 49922, views: 1143690, accounts: 1086848, error: null, at: now.toISOString() }, { pageId: 1, name: 'Lumi Gummies', platform: 'facebook', reach: null, views: 71788, accounts: null, error: null, at: now.toISOString() }, { pageId: 2, name: '@meherlane', platform: 'instagram', reach: 2237, views: 36121, accounts: 107055, error: null, at: now.toISOString() }] };
  if (p === '/marketing-plan/review') return review(money, u.searchParams.get('week'));
  if (p === '/marketing-plan/actions') return { today, canEdit: money, people: money ? [{ id: 1, name: 'Bilal Ahmed' }, { id: 2, name: 'Hira Khan' }] : [], rows: [
    { id: 1, text: 'Film two new opening shots for the sleep gummies', reason: 'Sleep gummies: 412 sold, 560 due by now.', sourceKey: 'product:P1', userId: 2, by: 'Hira Khan', dueOn: shift(-1), doneAt: null, mayTick: true },
    { id: 2, text: 'Ask the supplier for an earlier delivery', reason: null, sourceKey: null, userId: null, by: null, dueOn: shift(4), doneAt: null, mayTick: money },
    { id: 3, text: 'Pause the spring video', reason: null, sourceKey: null, userId: 1, by: 'Bilal Ahmed', dueOn: shift(-6), doneAt: now.toISOString(), mayTick: money }] };
  if (p.startsWith('/marketing-plan/calendar')) return calendar(p.slice('/marketing-plan/calendar'.length), u, money);
  if (p === '/marketing-plan/unbranded') return [{ id: 5, title: 'Winter reel, second cut' }, { id: 6, title: 'Price card' }];
  if (p === '/marketing-plan/settings') return { settings: { basis: 'gross', weights: W, tolerance: TOL, close: 0.15, prRatio: 0.02, creativeRatio: 0.005, prCategoryId: 3, creativeCategoryId: null, learners: [1, 2], perLearner: 1, owners: { sales: 1 }, weekly: true, reachSource: 'views', reachBrands: {} }, pages: [{ id: 1, name: 'Lumi Gummies', brandId: 1 }, { id: 2, name: 'Meher Lane Official', brandId: null }], brands: BR, people: [{ id: 1, name: 'Bilal Ahmed', role: 'marketer' }, { id: 2, name: 'Hira Khan', role: 'content_manager' }, { id: 3, name: 'Omar Siddiqui', role: 'graphic_designer' }], categories: [{ id: 3, name: 'PR & gifts' }, { id: 4, name: 'Rent' }] };
  if (p === '/marketing-plan/learnings') return { month: u.searchParams.get('month'), closed: false, perLearner: 1, owes: true, mayWrite: true, people: [{ id: 1, name: 'Bilal Ahmed', done: 1 }, { id: 2, name: 'Hira Khan', done: 0 }], rows: [{ id: 1, by: 'Bilal Ahmed', learned: 'Videos that show the product in the first second are watched twice as long.', applied: 'New opening rule for every video from this month.', at: now.toISOString(), mine: true, mayEdit: true }] };
  if (p !== '/marketing-plan/scorecard') return undefined;
  const year = Number(u.searchParams.get('year'));
  const brandId = Number(u.searchParams.get('brandId')) || 0;
  const mk = (i, scale) => {
    const a = hist[i];
    const t = 46e6 * scale;
    const row = (kpi, target, actual, achieved) => ({ kpi, target: !money && (kpi === 'sales' || kpi === 'budget') ? null : target, actual: !money && (kpi === 'sales' || kpi === 'budget') ? null : actual, achieved, result: res(achieved, TOL[kpi]) });
    return [row('sales', t, t * a, a), row('reach', 1026400, i % 4 === 2 ? null : 1026400 * a, i % 4 === 2 ? null : a), row('content', 390, Math.round(390 * (a - 0.05)), a - 0.05), row('ratio', 0.37, 0.35 / a, 0.37 / (0.35 / a)), row('budget', t * 0.395, t * 0.38, a > 0.9 ? 1 : 0.96), row('learning', 2, i % 2 ? 2 : 1, i % 2 ? 1 : 0.5)];
  };
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = `${year}-${String(i + 1).padStart(2, '0')}`;
    const state = m === CUR ? 'running' : m < CUR ? 'done' : 'ahead';
    const kpis = state === 'ahead' ? mk(i, 1).map((k) => ({ ...k, actual: null, achieved: null, result: null })) : mk(i, 1).map((k) => (state === 'running' && k.achieved != null && k.kpi !== 'ratio' ? { ...k, actual: k.actual == null ? null : k.actual * 0.08, achieved: k.achieved * 0.08 } : k));
    const scored = kpis.filter((k) => k.achieved != null);
    return {
      month: m, state, kpis, hits: kpis.filter((k) => k.result === 'hit').length, scored: scored.length,
      score: state === 'done' ? scored.reduce((a, k) => a + W[k.kpi] * Math.min(1, k.achieved), 0) / scored.reduce((a, k) => a + W[k.kpi], 0) : null,
      lines: money ? [{ line: 'ads', brandId: 1, budget: 14.98e6, spent: 14.6e6 }, { line: 'ads', brandId: 2, budget: 2.03e6, spent: 1.9e6 }, { line: 'ads', brandId: null, budget: null, spent: 420000 }, { line: 'pr', brandId: null, budget: 920000, spent: 830000 }, { line: 'creative', brandId: null, budget: 230000, spent: null }] : [],
      ads: money ? 16.9e6 : null, sales: money ? 46e6 * hist[i] : null, typed: ['reach'], made: { total: 360, video: 149, image: 211, noBrand: 2 },
      locked: state === 'done' && i < 11 ? { at: `${year}-${String(i + 2).padStart(2, '0')}-05T04:00:00Z`, salesNow: null } : null, reopened: false,
      brands: brandId ? [] : BR.map((b) => ({ id: b.id, kpis: state === 'ahead' ? mk(i, 1).map((k) => ({ ...k, actual: null, achieved: null })) : mk(i, b.id === 1 ? 0.88 : 0.12), made: { total: b.id === 1 ? 270 : 88, video: 110, image: 160, noBrand: 0 } })),
    };
  });
  return {
    year, today: now.toISOString().slice(0, 10), currency: 'PKR', basis: 'gross', reachSource: 'views', seesMoney: money, weights: W, tolerance: TOL, close: 0.15, owners: { sales: 'Bilal Ahmed', reach: 'Hira Khan', content: 'Hira Khan', ratio: 'Bilal Ahmed', budget: null, learning: null },
    brands: BR, brandId, can: { settings: ['owner', 'admin'].includes(ctx.role), typeReach: money, typeAll: ['owner', 'admin'].includes(ctx.role), targets: money },
    year_: { done: year < now.getUTCFullYear() ? 0.91 : 0.02, plan: year < now.getUTCFullYear() ? 1 : 0.02, kpis: [] }, months,
  };
};
