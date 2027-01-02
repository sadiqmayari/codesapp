import { brandOfPage, organicFbViews, reachError, splitIg, windows } from './reach-math';

const DAY = 86_400;
const s = (iso: string) => Date.parse(iso) / 1000;

describe('windows on the workspace clock (Karachi)', () => {
  const now = new Date('2027-01-02T10:00:00Z');
  it('31 days: people over the last 30, views over all of them', () => {
    const w = windows('2026-12', 300, now)!;
    expect(w.people).toEqual({ since: s('2026-12-01T19:00:00Z'), until: s('2026-12-31T19:00:00Z') });
    expect(w.views).toEqual([{ since: s('2026-11-30T19:00:00Z'), until: s('2026-12-01T19:00:00Z') }, w.people]);
  });
  it('30 days: one question', () => {
    const w = windows('2026-11', 300, now)!;
    expect(w.people.until - w.people.since).toBe(30 * DAY);
    expect(w.views).toHaveLength(1);
  });
  it('a running month ends now, a coming one has nothing', () => {
    expect(windows('2027-01', 300, now)!.people).toEqual({ since: s('2026-12-31T19:00:00Z'), until: s('2027-01-02T10:00:00Z') });
    expect(windows('2027-02', 300, now)).toBeNull();
  });
});

it('Instagram: ads and the unknown bucket are not organic', () => {
  const r = { data: [{ total_value: { value: 1_086_848, breakdowns: [{ results: [['DEFAULT_DO_NOT_USE', 1], ['CAROUSEL_CONTAINER', 3402], ['POST', 8333], ['REEL', 33054], ['AD', 1065484], ['STORY', 5128], ['CAROUSEL_ITEM', 5]].map(([k, v]) => ({ dimension_values: [k as string], value: v as number })) }] } }] };
  expect(splitIg(r)).toEqual({ total: 1_086_848, organic: 49_922 });
  expect(splitIg({ data: [] })).toBeNull();
});

it('Facebook: views not from ads', () => {
  expect(organicFbViews({ data: [{ values: [{ value: 2430, is_from_ads: '0' }, { value: 596250, is_from_ads: '1' }, { value: 10, is_from_ads: '0' }] }] })).toBe(2440);
  expect(organicFbViews({ data: [] })).toBeNull();
});

describe('which brand a Page counts for', () => {
  const brands = [{ id: 1, name: 'Sois' }, { id: 2, name: 'Yummy Gummy' }];
  it('same name', () => {
    expect(brandOfPage({ id: 9, name: 'YummyGummy' }, brands, {})).toBe(2);
    expect(brandOfPage({ id: 8, name: 'Sois Life Sciences - Your Wellness Partner' }, brands, {})).toBe(1);
  });
  it('a choice wins, 0 or an old brand means the whole only, unknown stays open', () => {
    expect(brandOfPage({ id: 9, name: 'YummyGummy' }, brands, { 9: 1 })).toBe(1);
    expect(brandOfPage({ id: 9, name: 'YummyGummy' }, brands, { 9: 0 })).toBeNull();
    expect(brandOfPage({ id: 7, name: 'Karachi deals' }, brands, {})).toBeNull();
    expect(brandOfPage({ id: 7, name: 'Karachi deals' }, [brands[0]], {})).toBe(1);
  });
});

it('a missing permission is said plainly', () => {
  expect(reachError('(#10) Application does not have permission', 10)).toMatch(/one more permission/);
  expect(reachError('Something else', 1)).toBe('Something else');
});
