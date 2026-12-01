import { adTax, buildPnl, change, dayInMonth, dueMonths, PnlInputs, prevMonth, resolvePnlSettings } from './pnl-math';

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
    expect(resolvePnlSettings(null)).toEqual({ adTax: { enabled: true, rates: { meta: 16, google: 16, tiktok: 16, snap: 16 } } });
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
