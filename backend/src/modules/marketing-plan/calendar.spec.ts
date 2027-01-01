import { before, coverDays, dayBoosts, daysOf, mergeOccasions, nameMatch, rangeProblem, steps, StepInput } from './calendar-math';
import { moodOf, occasionsOf } from './occasions';

const at = (k: string, y = 2027, c = 'PK') => occasionsOf(c, y).find((o) => o.key === `${y}:${k}`);

describe('occasions', () => {
  it('the sheet’s dates for 2027', () => {
    expect(at('eid-fitr')).toMatchObject({ from: '2027-03-10', to: '2027-03-12', moon: true });
    expect(at('mothers-day')?.from).toBe('2027-05-09');
    expect(at('fathers-day')?.from).toBe('2027-06-20');
    expect(at('black-friday')).toMatchObject({ from: '2027-11-26', title: 'Blessed Friday' });
    expect(at('aps-day')?.quiet).toBe(true);
    expect(at('ashura')).toMatchObject({ quiet: true, moon: true });
    expect(moodOf('PK', 2027, 6)).toMatch(/Muharram/);
  });
  it('other years keep public days, never guess a moon date', () => {
    expect(at('independence', 2028)?.from).toBe('2028-08-14');
    expect(occasionsOf('PK', 2028).some((o) => o.type === 'islamic')).toBe(false);
    expect(moodOf('PK', 2028, 1)).toBeNull();
  });
  it('other countries get no Pakistani days', () => {
    expect(at('pakistan-day', 2027, 'AE')).toBeUndefined();
    expect(at('black-friday', 2027, 'AE')?.title).toBe('Black Friday');
  });
  it('keys are unique and dates are real', () => {
    const l = occasionsOf('PK', 2027);
    expect(new Set(l.map((o) => o.key)).size).toBe(l.length);
    expect(l.every((o) => rangeProblem(o.from, o.to) === null)).toBe(true);
  });
  it('a corrected moon date is no longer an estimate; hidden stays known', () => {
    const m = mergeOccasions(occasionsOf('PK', 2027), [
      { template_key: '2027:eid-fitr', from: '2027-03-11', to: '2027-03-13', quiet: false, hidden: false },
      { template_key: '2027:psl', from: '2027-03-18', to: '2027-05-02', quiet: false, hidden: true },
    ]);
    expect(m.find((o) => o.key === '2027:eid-fitr')).toMatchObject({ from: '2027-03-11', moon: false, changed: true });
    expect(m.find((o) => o.key === '2027:psl')).toMatchObject({ hidden: true, changed: false });
  });
});

describe('dates', () => {
  it('checks ranges', () => {
    expect(rangeProblem('2027-02-30', '2027-03-01')).toMatch(/real dates/);
    expect(rangeProblem('2027-03-02', '2027-03-01')).toMatch(/before the first/);
    expect(rangeProblem('2027-01-01', '2027-05-01')).toMatch(/three months/);
    expect(rangeProblem('2027-05-07', '2027-05-09')).toBeNull();
  });
  it('compares with the same number of days before', () => {
    expect(daysOf('2027-01-01', '2027-01-07')).toBe(7);
    expect(before('2027-01-01', '2027-01-07')).toEqual({ from: '2026-12-25', to: '2026-12-31' });
  });
});

describe('suggestions', () => {
  it('matches on the words that matter', () => {
    expect(nameMatch("Mother's Day Bundle", 'Mothers day ads | CBO')).toBe(1);
    expect(nameMatch('Hydration Gummies Campaign', 'Hydration TOF')).toBe(0.5);
    expect(nameMatch('Product launch', 'New product launch ads')).toBe(0);
    expect(nameMatch('11.11 Sale', 'Kids Offer')).toBe(0);
  });
});

describe('steps', () => {
  const x = (o: Partial<StepInput> = {}): StepInput => ({ today: '2027-05-04', from: '2027-05-07', to: '2027-05-09', datesOpen: false, brief: true, content: { ready: 6, total: 10 }, stock: { short: [{ title: 'Folic acid', days: 2 }], checked: 2 }, linked: 0, ...o });
  const st = (o?: Partial<StepInput>) => Object.fromEntries(steps(x(o)).map((s) => [s.key, [s.state, s.text]]));
  it('three days before: what is missing is a warning', () => {
    expect(st()).toMatchObject({ plan: ['done', '3 days'], content: ['warn', '6 of 10 approved'], stock: ['warn', 'Folic acid: 2 of 3 days'], live: ['todo', 'Starts in 3 days'], result: ['todo', 'After the last day'] });
  });
  it('weeks before: the same things are just to do', () => {
    expect(st({ today: '2027-04-01' }).content[0]).toBe('todo');
    expect(st({ today: '2027-05-06' }).live[1]).toBe('Starts in 1 day');
  });
  it('unknown stock is not called enough', () => {
    expect(st({ stock: null }).stock).toEqual(['todo', 'Not known']);
    expect(st({ stock: { short: [], checked: 0 } }).stock[0]).toBe('todo');
  });
  it('running without anything linked is a warning; afterwards the result is ready', () => {
    expect(st({ today: '2027-05-07' }).live[0]).toBe('warn');
    expect(st({ today: '2027-05-07', linked: 1 }).live).toEqual(['done', 'Running']);
    expect(st({ today: '2027-05-10' }).result[0]).toBe('done');
  });
  it('cover counts the extra sales of the campaign', () => {
    expect(coverDays(300, 100, 0)).toBe(3);
    expect(coverDays(300, 100, 0.5)).toBe(2);
    expect(coverDays(300, 0, 0.5)).toBeNull();
  });
});

describe('daily pace', () => {
  const d = ['2027-11-10', '2027-11-11', '2027-11-12'];
  it('campaign days weigh more, overlaps do not multiply, quiet days can weigh less', () => {
    expect(dayBoosts([{ from: d[1], to: d[2], uplift: 1 }, { from: d[1], to: d[1], uplift: 2 }], d)).toEqual({ [d[1]]: 3, [d[2]]: 2 });
    expect(dayBoosts([{ from: d[0], to: d[0], uplift: -0.5 }, { from: d[1], to: d[1], uplift: null }], d)).toEqual({ [d[0]]: 0.5 });
  });
});
