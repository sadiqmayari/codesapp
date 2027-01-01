// Marketing plan, invented shop: three finished months, the fourth running… shown on last year so months exist.
const now = new Date();
const CUR = now.toISOString().slice(0, 7);
const W = { sales: 0.4, reach: 0.15, content: 0.15, ratio: 0.1, budget: 0.1, learning: 0.1 };
const TOL = { sales: 0.1, reach: 0.15, content: 0.15, ratio: 0.1, budget: 0.1, learning: 0.15 };
const res = (a, t) => (a == null ? null : a >= 1 - t ? 'hit' : a >= 1 - t - 0.15 ? 'close' : 'miss');
const BR = [{ id: 1, name: 'Lumi Gummies' }, { id: 2, name: 'Meher Lane' }];
const hist = [1.02, 0.94, 0.81, 0.97, 0.7, 1.05, 0.88, 0.92, 1.01, 0.79, 1.1, 0.83];
export default (u, ctx) => {
  const p = u.pathname.replace(/^\/api/, '');
  const money = ['owner', 'admin', 'marketer'].includes(ctx.role);
  if (p === '/marketing-plan/brands') return BR;
  if (p === '/marketing-plan/unbranded') return [{ id: 5, title: 'Winter reel, second cut' }, { id: 6, title: 'Price card' }];
  if (p === '/marketing-plan/settings') return { settings: { basis: 'gross', weights: W, tolerance: TOL, close: 0.15, prRatio: 0.02, creativeRatio: 0.005, prCategoryId: 3, creativeCategoryId: null, learners: [1, 2], perLearner: 1, owners: { sales: 1 } }, people: [{ id: 1, name: 'Bilal Ahmed', role: 'marketer' }, { id: 2, name: 'Hira Khan', role: 'content_manager' }, { id: 3, name: 'Omar Siddiqui', role: 'graphic_designer' }], categories: [{ id: 3, name: 'PR & gifts' }, { id: 4, name: 'Rent' }] };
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
    year, today: now.toISOString().slice(0, 10), currency: 'PKR', basis: 'gross', seesMoney: money, weights: W, tolerance: TOL, close: 0.15, owners: { sales: 'Bilal Ahmed', reach: 'Hira Khan', content: 'Hira Khan', ratio: 'Bilal Ahmed', budget: null, learning: null },
    brands: BR, brandId, can: { settings: ['owner', 'admin'].includes(ctx.role), typeReach: money, typeAll: ['owner', 'admin'].includes(ctx.role), targets: money },
    year_: { done: year < now.getUTCFullYear() ? 0.91 : 0.02, plan: year < now.getUTCFullYear() ? 1 : 0.02, kpis: [] }, months,
  };
};
