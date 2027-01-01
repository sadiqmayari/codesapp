import {
  Brand, brandOf, brandProblems, CatalogVariant, convert, dayShares, groupProducts, keepRate, openBundles, SaleRow, splitRest, suggestLink, totalNet, weekdayIndex,
} from './target-plan';

const v = (variant: string, product: string, over: Partial<CatalogVariant> = {}): CatalogVariant => ({
  variant, product, title: product, size: null, storeId: 1, itemId: null, price: 100, parts: [], ...over,
});
const row = (over: Partial<SaleRow>): SaleRow => ({ day: '2026-12-01', storeId: 1, variant: 'v1', title: 'x', units: 1, keptUnits: 1, gross: 100, net: 80, orders: 1, ...over });
const B: Brand[] = [
  { id: 1, name: 'YG', kind: 'products', storeId: 0 },
  { id: 2, name: 'Sois', kind: 'rest', storeId: 0 },
];

describe('brands', () => {
  it('joins one product listed in two stores by its stock item', () => {
    const g = groupProducts([
      v('v1', 'p1', { itemId: 7, size: '30' }), v('v2', 'p1', { itemId: 8, size: '60' }),
      v('v3', 'p9', { itemId: 8, storeId: 2, size: 'Default Title' }), v('v4', 'p3'),
    ]);
    expect(g).toHaveLength(2);
    expect(g.find((x) => x.key === 'p1')).toMatchObject({ keys: ['p1', 'p9'], storeIds: [1, 2], sizes: ['30', '60'] });
  });
  it('a ticked product wins over the store, the rest goes to the rest brand', () => {
    const owned = new Map([['p1', 1]]);
    expect(brandOf(B, owned, ['p0', 'p1'], 2)).toBe(1);
    expect(brandOf(B, owned, ['p5'], 1)).toBe(2);
    expect(brandOf([{ id: 5, name: 'S', kind: 'store', storeId: 1 }], new Map(), ['p5'], 1)).toBe(5);
    expect(brandOf([{ id: 5, name: 'S', kind: 'store', storeId: 1 }], new Map(), ['p5'], 3)).toBeNull();
  });
  it('an archived brand does not keep its products', () => {
    expect(brandOf(B, new Map([['p1', 99]]), ['p1'], 1)).toBe(2);
  });
  it('explains what is wrong with a brand list', () => {
    expect(brandProblems([{ name: 'A', kind: 'products', productKeys: ['x'] }])).toMatch(/all other products/);
    expect(brandProblems([{ name: 'A', kind: 'products', productKeys: ['x'] }, { name: 'a', kind: 'rest' }])).toMatch(/Two brands/);
    expect(brandProblems([{ name: 'A', kind: 'products', productKeys: [] }, { name: 'B', kind: 'rest' }])).toMatch(/Pick the products/);
    expect(brandProblems([{ name: 'A', kind: 'products', productKeys: ['x'] }, { name: 'B', kind: 'rest' }])).toBeNull();
    expect(brandProblems([{ name: 'A', kind: 'store' }, { name: 'B', kind: 'store' }])).toBeNull();
  });
});

describe('bundles', () => {
  const cat = new Map([v('b', 'pb', { parts: [{ variant: 'a', quantity: 2 }, { variant: 'c', quantity: 1 }] }), v('a', 'pa', { price: 100 }), v('c', 'pc', { price: 200 })].map((x) => [x.variant, x]));
  it('counts the products inside and shares the price, adding up to the bundle', () => {
    const out = openBundles([row({ variant: 'b', units: 3, keptUnits: 2, gross: 900, net: 500 })], cat);
    expect(out.map((r) => [r.variant, r.units, r.keptUnits])).toEqual([['a', 6, 4], ['c', 3, 2]]);
    expect(out.map((r) => r.gross)).toEqual([450, 450]);
    expect(out.reduce((s, r) => s + r.net, 0)).toBeCloseTo(500);
    expect(out.reduce((s, r) => s + r.orders, 0)).toBeCloseTo(1);
  });
  it('leaves plain and unknown lines alone', () => {
    const rows = [row({ variant: 'a' }), row({ variant: null })];
    expect(openBundles(rows, cat)).toEqual(rows);
  });
});

describe('gross and net', () => {
  it('rate from settled months, unknown when little was sold', () => {
    expect(keepRate([{ gross: 1000, net: 700, units: 40 }])).toBe(0.7);
    expect(keepRate([{ gross: 1000, net: 700, units: 29 }])).toBeNull();
    expect(keepRate([])).toBeNull();
  });
  it('converts both ways', () => {
    expect(convert(1000, 'gross', 'net', 0.7)).toBeCloseTo(700);
    expect(convert(700, 'net', 'gross', 0.7)).toBeCloseTo(1000);
    expect(convert(700, 'net', 'gross', null)).toBeNull();
    expect(convert(700, 'net', 'net', null)).toBe(700);
  });
  it('the total waits for every brand', () => {
    expect(totalNet(B, new Map([[1, 10], [2, 5]]))).toBe(15);
    expect(totalNet(B, new Map([[1, 10]]))).toBeNull();
    expect(totalNet([], new Map())).toBeNull();
  });
});

describe('daily pace', () => {
  const days = Array.from({ length: 30 }, (_, i) => `2027-04-${String(i + 1).padStart(2, '0')}`);
  it('shares add up to the month and follow the weekday', () => {
    const hist = Array.from({ length: 56 }, (_, i) => {
      const date = new Date(Date.UTC(2027, 1, 4 + i)).toISOString().slice(0, 10);
      return { date, value: new Date(`${date}T00:00:00Z`).getUTCDay() === 0 ? 200 : 100 };
    });
    const s = dayShares(days, weekdayIndex(hist));
    expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(s[3]).toBeGreaterThan(s[4]); // 4 Apr 2027 is a Sunday
  });
  it('no history = even days; a campaign day carries more', () => {
    const s = dayShares(days, weekdayIndex([]), { '2027-04-10': 2 });
    expect(s[0]).toBeCloseTo(1 / 31);
    expect(s[9]).toBeCloseTo(2 / 31);
  });
});

describe('products', () => {
  it('listed + others = target, and says when the list is too big', () => {
    expect(splitRest(100, [30, 20])).toEqual({ rest: 50, over: 0 });
    expect(splitRest(100, [80, 50])).toEqual({ rest: 0, over: 30 });
    expect(splitRest(null, [80])).toEqual({ rest: null, over: 0 });
  });
  it('suggests a product, then a brand, only on a clear majority', () => {
    expect(suggestLink(40, new Map([['a', 80], ['b', 20]]), new Map([[1, 100]]))).toEqual({ type: 'product', key: 'a', share: 0.8 });
    expect(suggestLink(40, new Map([['a', 50], ['b', 40], ['c', 10]]), new Map([[1, 90], [2, 10]]))).toEqual({ type: 'brand', brandId: 1, share: 0.9 });
    expect(suggestLink(40, new Map([['a', 50], ['b', 50]]), new Map([[1, 50], [2, 50]]))).toBeNull();
    expect(suggestLink(9, new Map([['a', 80]]), new Map([[1, 80]]))).toBeNull();
  });
});
