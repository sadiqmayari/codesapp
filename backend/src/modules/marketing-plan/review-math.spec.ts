import type { PlanGap } from '../growth/targets/plan-gap';
import { mainCause, mondayOf, ReasonInput, reasonsOf, reviewMonth, summaryOf } from './review-math';

const even = { now: 0.1, usual: 0.1 };
const gap = (brandId: number, name: string, expected: number, actual: number, parts: PlanGap['parts'] = [{ key: 'orders', value: actual - expected }]): PlanGap => ({
  brandId, name, basis: 'gross', expected, actual, gap: actual - expected, orders: 1, gross: actual, parts, losses: { discounts: even, cancelled: even, returned: even },
});
const base: ReasonInput = { month: '2027-01', running: true, gaps: [], products: [], stopped: [], opportunities: [], content: null, reachMissing: false, learningsOwed: [], events: [], onQuietDays: [] };
const product = { key: 'P', title: 'Ashwagandha', units: 3000, sold: 400, due: 0.5, spend: 90_000, adBudget: 300_000, stock: 500, segment: { id: 7, name: 'Bought Ashwagandha' } };

describe('reasons', () => {
  it('names each brand that is behind, not the sum', () => {
    const r = reasonsOf({ ...base, gaps: [gap(0, 'All brands', 100, 82), gap(1, 'Sois', 40, 42), gap(2, 'Yummy Gummy', 60, 40, [{ key: 'orders', value: -5 }, { key: 'aov', value: -15 }])] });
    expect(r.map((x) => x.key)).toEqual(['gap:2']);
    expect(r[0].text).toBe('Yummy Gummy is 33% behind the daily pace, mostly smaller orders than usual.');
    expect(r[0].amount).toBe(-20);
  });
  it('one brand speaks of sales, and under 5% is not a problem', () => {
    expect(reasonsOf({ ...base, gaps: [gap(0, 'Shop', 100, 80), gap(4, 'Shop', 100, 80)] })[0].text).toMatch(/^Sales are 20% behind/);
    expect(reasonsOf({ ...base, gaps: [gap(0, 'Shop', 100, 96), gap(4, 'Shop', 100, 96)] })).toEqual([]);
  });
  it('a product: pace, ad cost, stock, and who to message', () => {
    const r = reasonsOf({ ...base, products: [product] });
    expect(r.map((x) => x.key)).toEqual(['stock:P', 'cost:P', 'product:P']);
    expect(r[2].links[1].href).toBe('/broadcasts/new?segment=7');
    expect(r[1].text).toBe('Ashwagandha: ads cost 125% more per unit sold than planned.');
  });
  it('losses above usual only', () => {
    const g = gap(0, 'All', 100, 100); g.gross = 1000; g.losses = { discounts: even, cancelled: { now: 0.15, usual: 0.1 }, returned: { now: 0.02, usual: 0.1 } };
    const r = reasonsOf({ ...base, gaps: [g] });
    expect(r.map((x) => [x.key, Math.round(x.amount as number)])).toEqual([['loss:cancelled', -50]]);
  });
  it('content, campaigns, quiet days, learnings', () => {
    const r = reasonsOf({ ...base, content: { made: 10, target: 390, due: 0.5 }, learningsOwed: ['Anas', 'Zia', 'Waseem', 'Haris'], stopped: [{ id: 'c', name: 'Sleep', before: 5000, orders: 9 }],
      events: [{ id: 3, title: 'Eidi', inDays: 5, steps: [{ key: 'plan', state: 'done', text: '7 days' }, { key: 'brief', state: 'warn', text: 'Not written yet' }] }], onQuietDays: [{ title: 'Big sale', day: '2027-02-05', quiet: 'Kashmir Day', href: '/broadcasts' }] });
    const t = r.map((x) => x.text);
    expect(t).toContain('Eidi starts in 5 days. Brief: not written yet.');
    expect(t).toContain('"Big sale" is planned for Kashmir Day, a quiet day.');
    expect(t).toContain('No learning yet this month from Anas, Zia, Waseem and 1 more.');
    expect(t).toContain('Content: 10 approved, about 195 due by now.');
    expect(t).toContain('1 campaign that brought orders the week before did not run last week: Sleep.');
    expect(t.join(' ')).not.toMatch(/Rs|PKR/);
  });
  it('a finished month says under target and skips pace', () => {
    const r = reasonsOf({ ...base, running: false, gaps: [gap(0, 'A', 100, 80), gap(1, 'A', 100, 80)], products: [product] });
    expect(r[0].text).toMatch(/under target/);
    expect(r.some((x) => x.key.startsWith('product:') || x.key.startsWith('stock:'))).toBe(false);
  });
});

describe('words and dates', () => {
  it('cause follows the direction of the gap', () => {
    expect(mainCause(gap(0, '', 100, 120, [{ key: 'orders', value: 30 }, { key: 'aov', value: -10 }]))).toBe('more orders than planned');
    expect(mainCause(gap(0, '', 100, 80, [{ key: 'orders', value: 30 }, { key: 'aov', value: -50 }]))).toBe('smaller orders than usual');
  });
  it('summary', () => {
    const gaps = [gap(0, 'All', 100, 86)];
    expect(summaryOf({ running: true, monthName: 'January', gaps, reasons: [] })).toBe('January sales are at 86% of where they should be by now. The main reason: fewer orders than planned. Nothing urgent needs attention.');
    expect(summaryOf({ running: true, monthName: 'January', gaps: [], reasons: [] })).toMatch(/no sales target/);
  });
  it('weeks and months', () => {
    expect([mondayOf('2027-01-04'), mondayOf('2027-01-10'), mondayOf('2027-01-03')]).toEqual(['2027-01-04', '2027-01-04', '2026-12-28']);
    expect([reviewMonth('2027-01-03'), reviewMonth('2027-01-04')]).toEqual(['2026-12', '2027-01']);
  });
});
