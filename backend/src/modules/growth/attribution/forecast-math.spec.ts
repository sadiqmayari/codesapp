import { campaignSpend, fitResponse, forecastSeries, pastMonthEnds, projectDays, steadyHistory } from './forecast-math';

const day = (i: number, from = '2026-09-01') => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
const series = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => ({ date: day(i), value: f(i) }));
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe('month forecast', () => {
  it('a flat store stays flat, with a tight range', () => {
    const fc = forecastSeries(series(120, () => 1000), Array.from({ length: 30 }, (_, i) => day(120 + i)));
    expect(sum(fc.map((d) => d.mid))).toBeCloseTo(30_000, 0);
    expect(sum(fc.map((d) => d.lo))).toBeCloseTo(30_000, 0);
    expect(sum(fc.map((d) => d.hi))).toBeCloseTo(30_000, 0);
  });
  it('the drop after a sale event is not carried through the next month', () => {
    // 8 weeks at 1000, a week at 2200, then two slow weeks at 700.
    const h = series(77, (i) => (i < 56 ? 1000 : i < 63 ? 2200 : 700));
    const month = sum(projectDays(h, 31)) / 31;
    expect(month).toBeGreaterThan(850);
    expect(month).toBeLessThan(1150);
  });
  it('the range never ends below today, and low ≤ middle ≤ high', () => {
    const h = series(150, (i) => 1000 + 500 * Math.sin(i / 9));
    const fc = forecastSeries(h, Array.from({ length: 20 }, (_, i) => day(150 + i)), 3000);
    expect(fc[0].mid).toBe(3000);
    let lo = 0, mid = 0, hi = 0;
    for (const d of fc) {
      lo += d.lo; mid += d.mid; hi += d.hi;
      expect(d.lo).toBeGreaterThanOrEqual(0);
      expect(lo).toBeLessThanOrEqual(mid + 1e-6);
      expect(hi).toBeGreaterThanOrEqual(mid - 1e-6);
      expect(lo).toBeGreaterThanOrEqual(3000 - 1e-6);
    }
  });
  it('a young store that grew fast gets a usable range, open to both sides', () => {
    const h = series(110, (i) => (i < 60 ? 20 + i : 1000 + 60 * (i - 60)));
    const fc = forecastSeries(h, Array.from({ length: 31 }, (_, i) => day(110 + i)));
    const [lo, mid, hi] = (['lo', 'mid', 'hi'] as const).map((k) => sum(fc.map((d) => d[k])));
    expect(lo).toBeLessThan(mid * 0.8);
    expect(hi).toBeLessThanOrEqual(mid * 2.5 + 1);
  });
  it('handles no history and ignores scattered first days', () => {
    expect(forecastSeries([], ['2026-11-01'])[0].mid).toBe(0);
    const h = [...series(10, (i) => (i % 3 ? 0 : 5)), ...series(40, () => 100).map((p, i) => ({ ...p, date: day(10 + i) }))];
    expect(steadyHistory(h)[0].value).toBeGreaterThan(0);
    expect(steadyHistory(h).length).toBeLessThanOrEqual(41);
  });
  it('replays past months from the same day of the month', () => {
    const p = pastMonthEnds(series(122, () => 100), '2027-01-01'); // 1 Sep – 31 Dec 2026
    expect(p.months.map((m) => m.month)).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(p.avgErrorPct).toBe(0);
    // The 31st in a shorter month = its last day.
    expect(pastMonthEnds(series(150, () => 100), '2026-12-31').months[0].month).toBe('2026-11');
  });
});

describe('spend → sales curve', () => {
  it('finds a clean curve', () => {
    const f = fitResponse(Array.from({ length: 30 }, (_, i) => [1000 + i * 200, 5 * Math.pow(1000 + i * 200, 0.7)]));
    expect(f.b).toBeCloseTo(0.7, 2);
  });
  it('always has diminishing returns', () => {
    expect(fitResponse(Array.from({ length: 30 }, (_, i) => [1000 + i * 100, 2 * (1000 + i * 100)])).b).toBe(0.9);
  });
  it('a few noisy days keep the usual curve', () => {
    const f = fitResponse([[100, 900], [110, 200], [105, 1500], [120, 100], [95, 700], [101, 50], [99, 1200], [115, 300]]);
    expect(f.b).toBeGreaterThan(0.6);
    expect(f.b).toBeLessThan(0.8);
  });
  it('late orders after the stop do not lower the spend per day', () => {
    const f = fitResponse([[100, 200], [100, 200], [0, 40]]);
    expect(f.avgSpend).toBe(100);
    expect(f.avgRevenue).toBe(220);
    expect(f.days).toBe(2);
  });
});

describe('what a campaign spends now', () => {
  const today = '2027-01-01';
  const run = (from: number, to: number, v = 100) => new Map(Array.from({ length: to - from + 1 }, (_, i) => [day(from + i, today), v] as [string, number]));
  it('calendar days, not "days with data": an old campaign is stopped', () => {
    expect(campaignSpend(run(-50, -30), today, 'PAUSED')).toMatchObject({ stopped: 'paused', perDay: 100, lastSpend: day(-30, today) });
    expect(campaignSpend(run(-50, -5), today, 'ACTIVE').stopped).toBe('no_spend');
  });
  it('paused yesterday is stopped even though it spent this week', () => {
    expect(campaignSpend(run(-20, -1), today, 'CAMPAIGN_PAUSED').stopped).toBe('paused');
    expect(campaignSpend(run(-20, -1), today, 'ACTIVE', true).stopped).toBe('ended');
  });
  it('a live campaign = last 7 days; a new one = its own days; today alone counts', () => {
    expect(campaignSpend(run(-40, 0), today, 'ACTIVE')).toMatchObject({ stopped: null, perDay: 100 });
    expect(campaignSpend(run(-3, 0), today, 'ENABLED').perDay).toBe(100);
    expect(campaignSpend(run(0, 0, 40), today, 'ACTIVE')).toMatchObject({ stopped: null, perDay: 40 });
    expect(campaignSpend(new Map(), today, 'ACTIVE').stopped).toBe('no_spend');
  });
});
