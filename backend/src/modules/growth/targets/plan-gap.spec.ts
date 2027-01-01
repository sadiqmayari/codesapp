import { costOver, gapParts } from './plan-gap';

const sum = (p: Array<{ value: number }>) => p.reduce((a, x) => a + x.value, 0);
const usual = { discounts: 0.1, cancelled: 0.08, returned: 0.12, perOrder: 2000 };

describe('gap parts', () => {
  it('a finished net month: five parts make the gap', () => {
    const lost = { discounts: 150, cancelled: 90, returned: 100 };
    const x = { expected: 1400, actual: 1000 * 1.5 - 340, orders: 0.9, gross: 1500, lost, usual, settledNet: true };
    const p = gapParts(x);
    expect(p.map((q) => q.key)).toEqual(['orders', 'aov', 'discounts', 'cancelled', 'returned']);
    expect(sum(p)).toBeCloseTo(x.actual - x.expected, 6);
    expect(p[2].value).toBeCloseTo(0, 6); // exactly the usual 10%
    expect(p[3].value).toBeCloseTo(30, 6); // 90 instead of 120
    expect(p[4].value).toBeCloseTo(80, 6);
  });
  it('gross or a running month: orders and order size only', () => {
    const x = { expected: 1_000_000, actual: 800_000, orders: 500, gross: 1_000_000, lost: { discounts: 0, cancelled: 0, returned: 0 }, usual, settledNet: false };
    const p = gapParts(x);
    expect(p).toHaveLength(2);
    expect(sum(p)).toBeCloseTo(-200_000, 6);
    expect(p[1].value).toBeCloseTo(0, 6);
  });
  it('no sales, or no history', () => {
    const zero = { discounts: 0, cancelled: 0, returned: 0 };
    expect(gapParts({ expected: 500, actual: 0, orders: 0, gross: 0, lost: zero, usual, settledNet: false })).toEqual([{ key: 'orders', value: -500 }]);
    expect(sum(gapParts({ expected: 500, actual: 300, orders: 3, gross: 300, lost: zero, usual: { ...zero, perOrder: 0 }, settledNet: false }))).toBe(-200);
  });
  it('ad cost per unit', () => {
    expect(costOver({ units: 100, sold: 20, spend: 3000, adBudget: 10_000 })).toBeCloseTo(0.5);
    expect(costOver({ units: 100, sold: 20, spend: 2200, adBudget: 10_000 })).toBeNull();
    expect(costOver({ units: 100, sold: 5, spend: 9000, adBudget: 10_000 })).toBeNull();
    expect(costOver({ units: 100, sold: 50, spend: 9000, adBudget: null })).toBeNull();
  });
});
