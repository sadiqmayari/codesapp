import { adTax, applyPerOrderCosts, buildPnl, change, dayInMonth, dueMonths, perOrderRate, PnlInputs, prevMonth, resolvePnlSettings } from './pnl-math';

const base: PnlInputs = {
  shippedNet: 30_351_219,
  discounts: 2_592_554,
  shippedOrders: 8324,
  returnsReceived: 4_526_704,
  returnsParcels: 1242,
  cogsShipped: 7_202_993,
  cogsReturned: 1_074_187,
  unitsNoCost: 0,
  adSpend: { meta: 12_993_406, tiktok: 1_246_308, google: 271_002 },
  delivery: 2_274_365,
  deliveryStatements: 43,
  paymentFees: 79_533,
  payroll: 762_000,
  payrollApproved: false,
  expenses: {},
};

describe('resolvePnlSettings', () => {
  it('defaults to 16% on every platform, switched on', () => {
    expect(resolvePnlSettings(null)).toEqual({ adTax: { enabled: true, rates: { meta: 16, google: 16, tiktok: 16, snap: 16 } }, perOrderCosts: [] });
  });
  it('keeps saved values and clamps bad ones', () => {
    const s = resolvePnlSettings({ adTax: { enabled: false, rates: { meta: 19.5, google: -3, tiktok: 'x', snap: 500 } } });
    expect(s.adTax).toEqual({ enabled: false, rates: { meta: 19.5, google: 0, tiktok: 16, snap: 100 } });
  });
});

describe('adTax', () => {
  it('is spend × platform %', () => {
    expect(adTax({ meta: 12_993_406, tiktok: 1_246_308 }, resolvePnlSettings(null))).toEqual({ meta: 2_078_944.96, tiktok: 199_409.28 });
  });
  it('is 0 when switched off', () => {
    expect(adTax({ meta: 1000 }, resolvePnlSettings({ adTax: { enabled: false } }))).toEqual({ meta: 0 });
  });
});

describe('buildPnl', () => {
  const p = buildPnl(base, resolvePnlSettings(null));
  const line = (k: string) => p.lines.find((l) => l.key === k)!;

  it('net sales = shipped − returns received', () => {
    expect(p.netSales).toBe(25_824_515);
    expect(line('shipped_gross').amount).toBe(32_943_773);
  });
  it('COGS = shipped cost − returned cost', () => {
    expect(line('cogs').amount).toBe(6_128_806);
    expect(p.grossProfit).toBe(19_695_709);
  });
  it('works down to net profit (Sois Nov-2026)', () => {
    expect(line('ad_spend').amount).toBe(14_510_716);
    expect(line('ad_tax').amount).toBe(2_321_714.56);
    expect(p.netProfit).toBe(-252_619.56);
    expect(p.margins.net).toBe(-1);
  });
  it('sums operating expenses by category', () => {
    const q = buildPnl({ ...base, expenses: { Rent: 150_000, Packaging: 50_000 } }, resolvePnlSettings(null));
    expect(q.lines.find((l) => l.key === 'expenses')!.amount).toBe(200_000);
    expect(q.netProfit).toBe(p.netProfit - 200_000);
  });
  it('no % when there are no sales', () => {
    const q = buildPnl({ ...base, shippedNet: 0, returnsReceived: 0, discounts: 0 }, resolvePnlSettings(null));
    expect(q.margins.net).toBeNull();
  });
});

describe('dates', () => {
  it('change and previous month', () => {
    expect(change(100, 120)).toBe(20);
    expect(change(0, 5)).toBeNull();
    expect(prevMonth('2026-01')).toBe('2025-12');
  });
  it('recurring: months still owed', () => {
    expect(dueMonths({ startsOn: '2026-10-15', last: null, upTo: '2026-12' })).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(dueMonths({ startsOn: '2026-10-15', last: '2026-11', upTo: '2026-12' })).toEqual(['2026-12']);
    expect(dueMonths({ startsOn: '2026-10-01', endsOn: '2026-10-31', last: null, upTo: '2026-12' })).toEqual(['2026-10']);
  });
  it('day 31 becomes the last day of a short month', () => {
    expect(dayInMonth('2026-11', 31)).toBe('2026-11-30');
    expect(dayInMonth('2028-02', 30)).toBe('2028-02-29');
  });
});

describe('per-order costs (packaging)', () => {
  const s = resolvePnlSettings({
    perOrderCosts: [
      { categoryId: 7, rates: [{ from: '2026-12', rate: 40 }, { from: '2026-10', rate: 35 }] },
      { categoryId: 'x', rates: [{ from: '2026-10', rate: 5 }] },
      { categoryId: 9, rates: [{ from: 'bad', rate: 5 }] },
    ],
  });
  it('resolves, sorts the rate steps and drops bad entries', () => {
    expect(s.perOrderCosts).toEqual([{ categoryId: 7, rates: [{ from: '2026-10', rate: 35 }, { from: '2026-12', rate: 40 }] }]);
    expect(resolvePnlSettings(null).perOrderCosts).toEqual([]);
  });
  it('rate follows the month (history never rewritten)', () => {
    expect(perOrderRate(s, 7, '2026-09')).toBeNull();
    expect(perOrderRate(s, 7, '2026-11')).toBe(35);
    expect(perOrderRate(s, 7, '2027-01')).toBe(40);
  });
  it('replaces the bills with rate × shipped parcels; other categories unchanged', () => {
    const cats = [{ id: 7, name: 'Packaging', amount: 80_000 }, { id: 1, name: 'Rent', amount: 150_000 }];
    const r = applyPerOrderCosts(cats, 2000, s, '2026-11');
    expect(r.byCategory).toEqual({ Packaging: 70_000, Rent: 150_000 });
    expect(r.perOrder).toEqual([{ categoryId: 7, category: 'Packaging', rate: 35, parcels: 2000, amount: 70_000, bills: 80_000 }]);
  });
  it('charges even with no bills, using the saved name', () => {
    const r = applyPerOrderCosts([], 10, s, '2026-12', { 7: 'Packaging' });
    expect(r.byCategory).toEqual({ Packaging: 400 });
  });
  it('before the first step the bills count as usual', () => {
    const r = applyPerOrderCosts([{ id: 7, name: 'Packaging', amount: 80_000 }], 2000, s, '2026-09');
    expect(r.byCategory).toEqual({ Packaging: 80_000 });
    expect(r.perOrder).toEqual([]);
  });
});

describe('buildPnl with unfulfilled orders', () => {
  const s = resolvePnlSettings(null);
  const plain = buildPnl(base, s);
  const u = { orders: 214, net: 845_450, discounts: 134_950, cogs: 189_450 };
  const p = buildPnl({ ...base, unfulfilled: u }, s);
  const line = (k: string) => p.lines.find((l) => l.key === k)!;

  it('adds unfulfilled sales, discounts and cost', () => {
    expect(line('unfulfilled_gross').amount).toBe(980_400);
    expect(line('sales_total').amount).toBe(32_943_773 + 980_400);
    expect(line('discounts').amount).toBe(2_592_554 + 134_950);
    expect(line('discounts').parts).toEqual({ Shipped: 2_592_554, Unfulfilled: 134_950 });
    expect(p.netSales).toBe(plain.netSales + 845_450);
    expect(line('cogs').amount).toBe(6_128_806 + 189_450);
  });
  it('leaves returns and costs below gross profit alone', () => {
    expect(line('returns').amount).toBe(4_526_704);
    expect(p.netProfit).toBe(Math.round((plain.netProfit + 845_450 - 189_450) * 100) / 100);
  });
  it('has no extra lines when not asked for', () => {
    expect(plain.lines.find((l) => l.key === 'unfulfilled_gross')).toBeUndefined();
    expect(plain.lines.find((l) => l.key === 'discounts')!.parts).toBeUndefined();
  });
});
