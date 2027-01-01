// Growth → Targets, invented shop: two brands over two stores, day 12 of the month.
const now = new Date();
const Y = now.getUTCFullYear();
const mm = (i) => `${Y}-${String(i).padStart(2, '0')}`;
const CUR = mm(now.getUTCMonth() + 1);
const TODAY = now.toISOString().slice(0, 10);
const BRANDS = [{ id: 1, name: 'Lumi Gummies', kind: 'products', storeId: 0 }, { id: 2, name: 'Meher Lane', kind: 'rest', storeId: 0 }];
const STORES = [{ id: 1, name: 'Meher Lane' }, { id: 2, name: 'Lumi' }];
const T = { 1: [40.5, 45.8, 55.5, 55, 58, 58.4, 67.1, 77.2, 74.2, 78, 80.5, 76.8], 2: [5.5, 5.8, 6.8, 5.5, 5.9, 5.7, 7, 8.3, 7.8, 8.2, 8.5, 8] };
const KEEP = { 1: 0.72, 2: 0.78 };
const target = (b, i) => ({ brandId: b, month: mm(i + 1), basis: 'gross', amount: T[b][i] * 1e6, keepRate: KEEP[b], adRatio: 0.37, reach: Math.round((b === 1 ? 1e6 : 26400) * 1.2 ** i), content: b === 1 ? 300 : 90, net: T[b][i] * 1e6 * KEEP[b], gross: T[b][i] * 1e6 });
const PRODUCTS = [
  { key: 'p1', title: 'Ashwagandha, men’s formula', brandId: 1, units: 6000, avgPrice: 2830, salesTarget: 16980000, adBudget: 5000000, sold: 2010, soldToYesterday: 1940, spend: 2450000, stock: 9000, sizes: [], units90: 17200 },
  { key: 'p2', title: 'Kids multivitamins', brandId: 1, units: 3000, avgPrice: 2420, salesTarget: 7260000, adBudget: 2600000, sold: 1240, soldToYesterday: 1190, spend: 900000, stock: 1100, sizes: [{ label: '30 gummies', units: 1800, sold: 800 }, { label: '60 gummies', units: 1200, sold: 440 }], units90: 8100 },
  { key: 'p3', title: 'Hair, skin and nails', brandId: 1, units: 900, avgPrice: 2700, salesTarget: 2430000, adBudget: null, sold: 380, soldToYesterday: 365, spend: 0, stock: null, sizes: [], units90: 1200 },
];
function month(u) {
  const m = u.searchParams.get('month') || CUR;
  const b = Number(u.searchParams.get('brandId')) || 0;
  const state = m === CUR ? 'running' : m < CUR ? 'done' : 'ahead';
  const n = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
  const i = Number(m.slice(5, 7)) - 1;
  const tg = (b ? T[b][i] : T[1][i] + T[2][i]) * 1e6;
  const w = Array.from({ length: n }, (_, k) => 1 + 0.16 * Math.sin(k * 0.9));
  const ws = w.reduce((a, x) => a + x, 0);
  const done = state === 'done' ? n : state === 'ahead' ? 0 : Math.min(n, 12);
  const noise = [1.02, 0.97, 0.9, 0.88, 0.93, 0.86, 0.84, 0.99, 0.95, 0.82, 0.85, 0.4];
  const days = w.map((x, k) => ({ date: `${m}-${String(k + 1).padStart(2, '0')}`, share: x / ws, value: k < done ? Math.round((x / ws) * tg * noise[k % 12]) : null }));
  const soFar = days.reduce((a, d) => a + (d.value ?? 0), 0);
  const y = state === 'running' ? done - 1 : done;
  const share = days.slice(0, y).reduce((a, d) => a + d.share, 0);
  const upTo = days.slice(0, y).reduce((a, d) => a + (d.value ?? 0), 0);
  const list = b === 2 ? [] : PRODUCTS;
  return {
    month: m, state, currency: 'PKR', basis: 'gross', brandId: b || null, complete: true, target: tg, targetGross: tg, soFar, shareDone: share, expectedByNow: tg * share, upToYesterday: upTo,
    pacing: state === 'running' ? { needPerDay: (tg - soFar) / (n - done), recentPerDay: soFar / done, daysLeft: n - done, chance: 41, gap: tg * 0.05, status: 'at_risk' } : null,
    projected: state === 'running' ? { p10: tg * 0.84, p50: tg * 0.95, p90: tg * 1.06 } : null, days,
    needs: { orders: Math.round(tg / 3900), perOrder: 3900, daysInMonth: n, adBudget: tg * 0.37, reach: 1026400, content: 390, lastMonth: { month: `${Y - 1}-12`, gross: 35.4e6, net: 25.1e6 }, lastYear: { month: `${Y - 1}-${m.slice(5)}`, gross: 21.2e6, net: 15.4e6 }, best: { month: `${Y - 1}-10`, gross: 34.1e6 } },
    products: state === 'ahead' ? list.map((p) => ({ ...p, sold: 0, soldToYesterday: 0, spend: 0 })) : list,
    others: { sales: tg - list.reduce((a, p) => a + p.salesTarget, 0), salesOver: 0, adBudget: tg * 0.37 - 7.6e6, adBudgetOver: 0, spend: 1830000 },
    addable: [{ key: 'p4', title: 'Multivitamin men', units90: 7600, gross90: 9100000 }, { key: 'p5', title: 'Marine collagen', units90: 1100, gross90: 4950000 }, { key: 'p6', title: 'B complex', units90: 2500, gross90: 3600000 }],
    ads: { total: 5180000, unlinked: state === 'ahead' ? 0 : 2240000, all: 7420000 },
  };
}
export default (u) => {
  switch (u.pathname.replace(/^\/api/, '')) {
    case '/growth/plan': {
      const y = Number(u.searchParams.get('year'));
      const on = y === Y;
      return { year: y, today: TODAY, currency: 'PKR', brands: BRANDS, stores: STORES, keepRates: KEEP, targets: on ? [1, 2].flatMap((b) => T[b].map((_, i) => target(b, i))) : [], totals: on ? T[1].map((_, i) => ({ month: mm(i + 1), net: T[1][i] * 1e6 * 0.72 + T[2][i] * 1e6 * 0.78, fromPlan: true })) : [] };
    }
    case '/growth/plan/history': {
      const rows = [];
      for (const b of [1, 2]) for (let i = 0; i < 12; i++) {
        const g = T[b][i] * 1e6 * 0.55;
        rows.push({ brandId: b, month: `${Y - 1}-${String(i + 1).padStart(2, '0')}`, gross: g, net: g * 0.72 });
        if (mm(i + 1) <= CUR) rows.push({ brandId: b, month: mm(i + 1), gross: T[b][i] * 1e6 * (mm(i + 1) === CUR ? 0.36 : 0.96), net: T[b][i] * 1e6 * 0.7 });
      }
      return { year: Y, rows };
    }
    case '/growth/plan/month': return month(u);
    case '/growth/plan/brands': return { brands: BRANDS, stores: STORES, products: [...PRODUCTS.map((p) => ({ key: p.key, title: p.title, storeIds: [1, 2], sold90: 9e6, brandId: 1 })), { key: 'p4', title: 'Multivitamin men', storeIds: [1, 2], sold90: 9.1e6, brandId: 1 }, { key: 'p5', title: 'Marine collagen', storeIds: [1], sold90: 4.9e6, brandId: null }, { key: 'p9', title: 'Cod liver oil', storeIds: [1], sold90: 0, brandId: null }] };
    case '/growth/plan/changes': return [
      { id: 3, kind: 'product', label: 'Kids multivitamins', month: CUR, by: 'Hira', at: now.toISOString(), old: { units: 2600, adBudget: 2200000 }, new: { units: 3000, adBudget: 2600000 }, undone: false },
      { id: 2, kind: 'brand', label: 'Lumi Gummies', month: CUR, by: 'Bilal', at: now.toISOString(), old: { basis: 'gross', amount: 38000000, adRatio: 0.35 }, new: { basis: 'gross', amount: 40500000, adRatio: 0.37 }, undone: false },
      { id: 1, kind: 'product', label: 'Hair, skin and nails', month: CUR, by: 'Hira', at: now.toISOString(), old: null, new: { units: 900, adBudget: null }, undone: true },
    ];
    case '/growth/plan/ad-links': return {
      total: 14000000, known: 4750000, currency: 'PKR',
      ads: [
        { adId: 'a1', name: 'Dhamaka existing', campaign: 'Pro Max sales', campaignId: 'c1', platform: 'meta', thumb: null, url: null, spend: 1878508, hint: { orders: 200, productKey: null, title: null, brandId: 1, share: 97 } },
        { adId: 'a2', name: 'Gym coach, long version with a very long ad name that does not fit', campaign: 'Men’s formula, all existing', campaignId: 'c2', platform: 'meta', thumb: null, url: null, spend: 760151, hint: { orders: 184, productKey: 'p1', title: 'Ashwagandha, men’s formula', brandId: null, share: 91 } },
        { adId: 'a3', name: 'Top of funnel reel', campaign: 'Generic ads', campaignId: 'c3', platform: 'tiktok', thumb: null, url: null, spend: 241661, hint: { orders: 0, productKey: null, title: null, brandId: null, share: null } },
      ],
      links: [{ id: 1, level: 'ad', name: 'Kids gummy review', title: 'Kids multivitamins', brandId: null }],
    };
    default: return undefined;
  }
};
