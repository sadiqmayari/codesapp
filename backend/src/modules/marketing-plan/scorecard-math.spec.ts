import { countLearnings, DEFAULT_PLAN_SETTINGS as S, Facts, hideMoney, KpiScore, likelyNet, lockable, monthScore, resolvePlanSettings, resultOf, scoreKpis, settingsProblem, yearScore } from './scorecard-math';

const facts = (o: Partial<Facts> = {}): Facts => ({
  salesTarget: 46e6, sales: 46e6, reachTarget: 1_026_400, reach: 1_026_400, contentTarget: 390, content: 390, ratioTarget: 0.37, ads: 0.37 * 46e6,
  budget: 18_170_000, spent: 18_170_000, learningTarget: 6, learning: 6, ...o,
});
const of = (k: KpiScore[], kpi: string) => k.find((x) => x.kpi === kpi) as KpiScore;

describe('one month', () => {
  it('everything on target = 100%', () => {
    const k = scoreKpis(facts(), S);
    expect(k.map((x) => x.result)).toEqual(['hit', 'hit', 'hit', 'hit', 'hit', 'hit']);
    expect(monthScore(k, S)).toBeCloseTo(1);
  });
  it('the sheet: hit, close, miss at its own limits', () => {
    expect(resultOf(0.9, 0.1, 0.15)).toBe('hit');
    expect(resultOf(0.8999, 0.1, 0.15)).toBe('close');
    expect(resultOf(0.75, 0.1, 0.15)).toBe('close');
    expect(resultOf(0.7499, 0.1, 0.15)).toBe('miss');
    expect(resultOf(null, 0.1, 0.15)).toBeNull();
  });
  it('goals without data are left out, not counted as zero', () => {
    const k = scoreKpis(facts({ reach: null, learning: null, sales: 23e6, ads: null, spent: null }), S);
    expect(of(k, 'reach').result).toBeNull();
    // sales 0.4 × 0.5 + content 0.15 over 0.55
    expect(monthScore(k, S)).toBeCloseTo(0.35 / 0.55);
    expect(monthScore(scoreKpis(facts({ sales: null, reach: null, content: null, ads: null, spent: null, learning: null }), S), S)).toBeNull();
  });
  it('a zero target is no target', () => {
    expect(of(scoreKpis(facts({ contentTarget: 0 }), S), 'content').achieved).toBeNull();
  });
  it('points stop at the weight, the percentage does not', () => {
    const k = scoreKpis(facts({ sales: 92e6, ads: 0.37 * 92e6 }), S);
    expect(of(k, 'sales').achieved).toBe(2);
    expect(monthScore(k, S)).toBeCloseTo(1);
  });
  it('spend ratio: lower is better', () => {
    expect(of(scoreKpis(facts({ ads: 0.74 * 46e6 }), S), 'ratio').achieved).toBeCloseTo(0.5);
    expect(of(scoreKpis(facts({ ads: 0 }), S), 'ratio').achieved).toBe(1);
  });
  it('under budget: full points only when sales are hit', () => {
    expect(of(scoreKpis(facts({ spent: 9_085_000 }), S), 'budget').achieved).toBe(1);
    expect(of(scoreKpis(facts({ spent: 9_085_000, sales: 30e6 }), S), 'budget').achieved).toBeCloseTo(0.5);
    expect(of(scoreKpis(facts({ spent: 9_085_000, sales: null }), S), 'budget').achieved).toBeCloseTo(0.5);
    expect(of(scoreKpis(facts({ spent: 27_255_000 }), S), 'budget').achieved).toBeCloseTo(0.5);
    expect(of(scoreKpis(facts({ spent: 60e6 }), S), 'budget').achieved).toBe(0);
  });
});

describe('the year', () => {
  const m = (o: Partial<Facts>, finished = true) => ({ kpis: scoreKpis(facts(o), S), finished });
  const none = { sales: null, reach: null, content: null, ads: null, spent: null, learning: null };
  it('three perfect months of twelve = a quarter done, on plan', () => {
    const y = yearScore([...Array(3).fill(m({})), ...Array(9).fill(m(none, false))], S);
    expect(y.done).toBeCloseTo(0.25);
    expect(y.plan).toBeCloseTo(0.25);
    expect(y.kpis.every((k) => k.state === 'on_plan')).toBe(true);
  });
  it('a running month does not count yet', () => {
    expect(yearScore([m({}), m({}, false), ...Array(10).fill(m(none, false))], S).done).toBeCloseTo(1 / 12);
  });
  it('months without a target are filled with the average', () => {
    const y = yearScore([m({}), ...Array(11).fill(m({ ...none, salesTarget: null }, false))], S);
    expect(y.kpis[0].target).toBe(46e6 * 12);
  });
  it('ahead and behind', () => {
    const y = yearScore([m({ sales: 60e6, content: 200 }), ...Array(11).fill(m(none, false))], S);
    expect(y.kpis[0].state).toBe('ahead');
    expect(y.kpis[2].state).toBe('behind');
  });
});

describe('settings and small rules', () => {
  it('bad settings fall back, weights must make 100%', () => {
    expect(resolvePlanSettings(null)).toEqual(S);
    const s = resolvePlanSettings({ basis: 'x', weights: { sales: 'a', reach: 9 }, learners: [3, 3, -1, 'q'], owners: { sales: 4, other: 1 }, close: -1 });
    expect(s).toMatchObject({ basis: 'gross', learners: [3], owners: { sales: 4 }, close: 0 });
    expect(s.weights.sales).toBe(0.4);
    expect(settingsProblem(s)).toMatch(/100%/);
    expect(settingsProblem(S)).toBeNull();
  });
  it('a young month is not flattered by returns still to come', () => {
    expect(likelyNet(100, 80, 0.7, 5)).toBe(70);
    expect(likelyNet(100, 60, 0.7, 5)).toBe(60);
    expect(likelyNet(100, 80, 0.7, 45)).toBe(80);
  });
  it('one person cannot fill everyone’s learnings', () => {
    expect(countLearnings(new Map([[1, 6], [9, 2]]), [1, 2, 3], 1)).toBe(1);
  });
  it('locks on the 5th of the next month', () => {
    expect(lockable('2026-12', '2027-01-04')).toBe(false);
    expect(lockable('2026-12', '2027-01-05')).toBe(true);
  });
  it('amounts are hidden, percentages stay', () => {
    const k = hideMoney(scoreKpis(facts(), S));
    expect(of(k, 'sales')).toMatchObject({ target: null, actual: null, achieved: 1, result: 'hit' });
    expect(of(k, 'content').actual).toBe(390);
  });
});
