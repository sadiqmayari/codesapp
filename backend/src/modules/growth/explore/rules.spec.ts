import { actionIds, changesFor, describeRule, matchKey, normalizeRule, RuleError, shouldFire, toExploreSpec } from './rules';

const pauseRule = {
  periodDays: 7,
  metrics: ['spend'],
  by: ['ad'],
  having: [{ metric: 'roas', op: '<', value: 1.2 }, { metric: 'spend', op: '>=', value: 5000 }],
  action: { type: 'pause' },
};

describe('growth rules', () => {
  it('normalises a pause rule', () => {
    const s = normalizeRule(pauseRule);
    expect(s.action).toEqual({ type: 'pause' });
    expect(s.model).toBe('last');
    expect(s.win).toBe(28);
    expect(s.having).toHaveLength(2);
  });

  it('refuses bad rules with plain messages', () => {
    expect(() => normalizeRule({ ...pauseRule, having: [] })).toThrow(RuleError);
    expect(() => normalizeRule({ ...pauseRule, periodDays: 120 })).toThrow(/1 to 90/);
    expect(() => normalizeRule({ ...pauseRule, by: ['city'] })).toThrow(/pause/);
    expect(() => normalizeRule({ ...pauseRule, by: ['ad'], action: { type: 'scale', pct: 20 } })).toThrow(/each campaign/);
    expect(() => normalizeRule({ ...pauseRule, by: ['campaign'], action: { type: 'scale', pct: 300 } })).toThrow(RuleError);
    expect(() => normalizeRule({ ...pauseRule, having: [{ metric: 'nope', op: '<', value: 1 }] })).toThrow(RuleError);
    // Ad spend can't be split by city — the Explore validator's message comes through.
    expect(() => normalizeRule({ periodDays: 7, metrics: [], by: ['city'], having: [{ metric: 'spend', op: '>', value: 1 }] })).toThrow(/City/);
  });

  it('builds the explore question over a rolling window, worst first', () => {
    const s = normalizeRule(pauseRule);
    const q = toExploreSpec(s, '2026-12-18', 3);
    expect(q.from).toBe('2026-12-12');
    expect(q.to).toBe('2026-12-18');
    expect(q.metrics).toEqual(['roas', 'spend']);
    expect(q.sort).toEqual({ metric: 'roas', dir: 'asc' });
    expect(q.storeId).toBe(3);
    expect(toExploreSpec({ ...s, periodDays: 1 }, '2026-12-18').from).toBe('2026-12-18');
  });

  it('turns matches into changes (max 10, residual rows skipped)', () => {
    const s = normalizeRule(pauseRule);
    const rows = [{ keys: ['111'] }, { keys: ['c:9'] }, { keys: [''] }, { keys: ['222'] }];
    expect(actionIds(s, rows)).toEqual(['111', '222']);
    expect(changesFor(s, ['111'])).toEqual([{ kind: 'patch', level: 'ad', entityId: '111', patch: { status: 'PAUSED' } }]);
    const scale = normalizeRule({ ...pauseRule, by: ['campaign'], action: { type: 'scale', pct: 20 } });
    expect(changesFor(scale, Array.from({ length: 15 }, (_, i) => String(i + 1)))).toHaveLength(10);
    expect(changesFor(scale, ['5'])[0]).toEqual({ kind: 'scale', campaignId: '5', pct: 20 });
    const alert = normalizeRule({ ...pauseRule, action: { type: 'alert' } });
    expect(actionIds(alert, rows)).toEqual([]);
  });

  it('fires on new matches or after the cooldown only', () => {
    const now = new Date('2026-12-18T12:00:00Z');
    const base = { matched: 2, key: 'a', lastKey: 'a', cooldownHours: 24, now };
    expect(shouldFire({ ...base, lastFiredAt: null })).toBe(true);
    expect(shouldFire({ ...base, lastFiredAt: new Date('2026-12-18T06:00:00Z') })).toBe(false);
    expect(shouldFire({ ...base, key: 'b', lastFiredAt: new Date('2026-12-18T06:00:00Z') })).toBe(true);
    expect(shouldFire({ ...base, lastFiredAt: new Date('2026-12-17T11:00:00Z') })).toBe(true);
    expect(shouldFire({ ...base, matched: 0, lastFiredAt: null })).toBe(false);
    expect(matchKey([{ keys: ['b'] }, { keys: ['a'] }])).toBe(matchKey([{ keys: ['a'] }, { keys: ['b'] }]));
  });

  it('describes a rule in plain words', () => {
    const d = describeRule(normalizeRule(pauseRule));
    expect(d).toMatch(/each ad over the last 7 days/i);
    expect(d).toMatch(/below 1.2×/);
    expect(d).toMatch(/suggest pausing/);
    expect(describeRule(normalizeRule({ periodDays: 1, metrics: [], by: [], having: [{ metric: 'returnRate', op: '>', value: 20 }] }))).toMatch(/whole store over today.*above 20%/);
  });
});
