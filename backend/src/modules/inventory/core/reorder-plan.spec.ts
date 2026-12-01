import { applyBudget, demandRate, planItem, safetyStock } from './reorder-plan';

describe('reorder-plan.demandRate', () => {
  it('weights recent weeks and leaves out out-of-stock days', () => {
    const daily = [...Array(62).fill(1), ...Array(28).fill(3)];
    const d = demandRate(daily);
    expect(d.perDay).toBeCloseTo(0.6 * 3 + 0.4 * (62 + 84) / 90, 2);
    const out = daily.map((_, i) => i >= 80); // last 10 days out of stock
    const zeroed = daily.map((u, i) => (i >= 80 ? 0 : u));
    expect(demandRate(zeroed, out).perDay).toBeGreaterThan(demandRate(zeroed).perDay);
  });
  it('is 0 with no history', () => {
    expect(demandRate([]).perDay).toBe(0);
  });
});

describe('reorder-plan.planItem', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  it('suggests demand × (lead + cover) + safety − stock − on the way, by pack', () => {
    const r = planItem({ perDay: 10, sigma: 0, readyToSell: 100, incoming: [{ qty: 50, at: null }], leadDays: 14, coverDays: 30, safetyDays: 7, serviceLevel: 95, packSize: 100, now });
    // 10 × 44 − 100 − 50 = 290 → 300 by pack
    expect(r.suggested).toBe(300);
    expect(r.daysCover).toBe(15); // (100 + 50 arriving inside lead time) / 10
    expect(r.low).toBe(true); // 15 < 14 + 7
  });
  it('honours the minimum order', () => {
    expect(planItem({ perDay: 1, sigma: 0, readyToSell: 0, incoming: [], leadDays: 7, coverDays: 7, safetyDays: 0, serviceLevel: 95, moq: 50, now }).suggested).toBe(50);
  });
  it('finds the stockout date with deliveries on their day', () => {
    const r = planItem({ perDay: 10, sigma: 0, readyToSell: 30, incoming: [{ qty: 100, at: new Date('2026-12-02T00:00:00Z') }], leadDays: 30, coverDays: 0, safetyDays: 0, serviceLevel: 95, now });
    expect(r.stockoutOn).toBe('2026-12-14');
  });
  it('flags out of stock and no-sales items', () => {
    expect(planItem({ perDay: 0, sigma: 0, readyToSell: 0, incoming: [], leadDays: 7, coverDays: 30, safetyDays: 7, serviceLevel: 95, now })).toMatchObject({ out: true, suggested: 0, daysCover: null });
  });
  it('adds safety stock from demand swings', () => {
    expect(safetyStock(4, 9, 95)).toBe(Math.ceil(1.6449 * 4 * 3));
  });
});

describe('reorder-plan.applyBudget', () => {
  it('keeps the most urgent inside the budget', () => {
    const rows = [
      { id: 1, suggested: 10, unitCost: 100, stockoutOn: '2026-12-20', packSize: null },
      { id: 2, suggested: 10, unitCost: 100, stockoutOn: '2026-12-05', packSize: null },
    ];
    const out = applyBudget(rows, 1500);
    expect(out.find((r) => r.id === 2)!.suggested).toBe(10);
    expect(out.find((r) => r.id === 1)!.suggested).toBe(5);
  });
});
