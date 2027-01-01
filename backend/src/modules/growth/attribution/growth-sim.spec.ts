import { simulateBudgets } from '../../../../../frontend/src/lib/growth-sim';

const c = (campaignId: string, dailySpend: number, roas: number, b = 0.7) =>
  ({ campaignId, name: campaignId, platform: 'meta', account: null, status: 'ACTIVE', stopped: null, lastSpend: null, a: (dailySpend * roas) / Math.pow(dailySpend, b), b, dailySpend, dailyExpected: dailySpend * roas, maxDay: dailySpend * 1.2, days: 30, thin: false });

describe('budget simulator', () => {
  it('nothing moved = exactly zero', () => {
    const s = simulateBudgets([c('a', 99604.37, 1.2), c('b', 41942.9, 1.14)], {}, 1.41);
    expect([s.deltaSpend, s.deltaNet, s.deltaProfit]).toEqual([0, 0, 0]);
  });
  it('more sales below break-even is a loss', () => {
    const s = simulateBudgets([c('a', 1000, 1.5)], { a: 1200 }, 1.41);
    expect(s.deltaNet).toBeGreaterThan(s.deltaSpend);
    expect(s.deltaProfit).toBeLessThan(0);
  });
  it('switching a losing campaign off gains profit; unknown break-even = no profit figure', () => {
    expect(simulateBudgets([c('a', 1000, 1.1)], { a: 0 }, 1.41).deltaProfit).toBeGreaterThan(0);
    expect(simulateBudgets([c('a', 1000, 1.1)], { a: 0 }, null).deltaProfit).toBeNull();
  });
  it('flags a budget far above anything it spent', () => {
    const r = simulateBudgets([c('a', 1000, 2)], { a: 2000 }, 1.4).rows[0];
    expect(r.beyond).toBe(true);
    expect(r.marginal).toBeCloseTo(1.4, 6);
  });
});
