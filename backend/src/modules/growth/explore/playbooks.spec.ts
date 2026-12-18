import { describeSchedule, fallbackSummary, isDue, lastSlot, mergeChanges, normalizeSchedule, normalizeSteps, PlaybookError } from './playbooks';
import { describeRule, normalizeRule, toExploreSpec } from './rules';

const PKT = 300; // UTC+5

describe('playbooks', () => {
  it('accepts report steps (no conditions) and rule steps', () => {
    const steps = normalizeSteps([
      { title: 'Top ads', spec: { periodDays: 7, metrics: ['roas', 'spend'], by: ['ad'], having: [], limit: 10 } },
      { title: 'Losers', spec: { periodDays: 7, metrics: ['spend'], by: ['ad'], having: [{ metric: 'roas', op: '<', value: 1 }], action: { type: 'pause' } } },
    ]);
    expect(steps).toHaveLength(2);
    expect(steps[0].spec.limit).toBe(10);
    const q = toExploreSpec(steps[0].spec, '2026-12-18');
    expect(q.limit).toBe(10);
    expect(q.sort).toEqual({ metric: 'roas', dir: 'desc' });
    expect(describeRule(steps[0].spec)).toMatch(/^Top 10 ad rows/);
  });

  it('refuses bad steps with the step number', () => {
    expect(() => normalizeSteps([])).toThrow(PlaybookError);
    expect(() => normalizeSteps([{ title: 'x', spec: { periodDays: 7, metrics: [], by: ['ad'], having: [] } }])).toThrow(/Step 1.*at least one number/);
    expect(() => normalizeSteps([{ title: 'x', spec: { periodDays: 7, metrics: ['spend'], by: ['ad'], having: [], action: { type: 'pause' } } }])).toThrow(/needs a condition/);
    expect(() => normalizeSteps(Array.from({ length: 9 }, () => ({ spec: { periodDays: 7, metrics: ['spend'], by: [], having: [] } })))).toThrow(/At most 8/);
    // Rules (not playbooks) still need a condition.
    expect(() => normalizeRule({ periodDays: 7, metrics: ['spend'], by: [], having: [] })).toThrow(/condition/);
  });

  it('normalises schedules', () => {
    expect(normalizeSchedule({ every: 'weekly', dow: 1, hour: 9 })).toEqual({ every: 'weekly', dow: 1, hour: 9 });
    expect(normalizeSchedule(undefined)).toEqual({ every: 'manual' });
    expect(() => normalizeSchedule({ every: 'daily', hour: 24 })).toThrow(PlaybookError);
    expect(() => normalizeSchedule({ every: 'weekly', dow: 7, hour: 9 })).toThrow(PlaybookError);
    expect(describeSchedule({ every: 'weekly', dow: 1, hour: 9 })).toBe('Every Monday at 09:00');
  });

  it('finds the last slot on the tenant clock', () => {
    // Thu 2026-12-17 10:30 PKT = 05:30 UTC.
    const now = new Date('2026-12-17T05:30:00Z');
    expect(lastSlot({ every: 'daily', hour: 9 }, now, PKT)?.toISOString()).toBe('2026-12-17T04:00:00.000Z');
    expect(lastSlot({ every: 'daily', hour: 11 }, now, PKT)?.toISOString()).toBe('2026-12-16T06:00:00.000Z');
    expect(lastSlot({ every: 'weekly', dow: 1, hour: 9 }, now, PKT)?.toISOString()).toBe('2026-12-14T04:00:00.000Z');
    expect(lastSlot({ every: 'weekly', dow: 4, hour: 11 }, now, PKT)?.toISOString()).toBe('2026-12-10T06:00:00.000Z');
    expect(lastSlot({ every: 'manual' }, now, PKT)).toBeNull();
  });

  it('is due once per slot, not before creation, not when stale', () => {
    const s = { every: 'daily' as const, hour: 9 };
    const created = new Date('2026-12-01T00:00:00Z');
    const now = new Date('2026-12-17T05:30:00Z'); // slot 04:00 UTC
    expect(isDue(s, { now, offMin: PKT, lastRunAt: null, createdAt: created })).toBe(true);
    expect(isDue(s, { now, offMin: PKT, lastRunAt: new Date('2026-12-17T04:01:00Z'), createdAt: created })).toBe(false);
    expect(isDue(s, { now, offMin: PKT, lastRunAt: new Date('2026-12-16T04:01:00Z'), createdAt: created })).toBe(true);
    expect(isDue(s, { now, offMin: PKT, lastRunAt: null, createdAt: new Date('2026-12-17T05:00:00Z') })).toBe(false);
    expect(isDue(s, { now: new Date('2026-12-17T12:00:00Z'), offMin: PKT, lastRunAt: null, createdAt: created })).toBe(false);
  });

  it('merges changes across steps, one per object, max 10', () => {
    const out = mergeChanges([
      [{ kind: 'patch', level: 'ad', entityId: '1', patch: { status: 'PAUSED' } }, { kind: 'scale', campaignId: '9', pct: 20 }],
      [{ kind: 'patch', level: 'ad', entityId: '1', patch: { status: 'PAUSED' } }, { kind: 'patch', level: 'campaign', entityId: '9', patch: { status: 'PAUSED' } }],
    ]);
    expect(out).toHaveLength(2);
    const many = mergeChanges([Array.from({ length: 15 }, (_, i) => ({ kind: 'scale' as const, campaignId: String(i), pct: 10 }))]);
    expect(many).toHaveLength(10);
  });

  it('writes a plain fallback summary', () => {
    const s = fallbackSummary(
      [
        { title: 'Losers', isRule: true, matched: 2, topLabels: ['Ad A', 'Ad B'] },
        { title: 'Cities', isRule: true, matched: 0, topLabels: [] },
        { title: 'Top ads', isRule: false, matched: 10, topLabels: ['Ad C'] },
      ],
      2,
    );
    expect(s).toBe('Losers: 2 found (Ad A, Ad B). Cities: nothing found. Top ads: top Ad C. 2 suggested changes waiting for you.');
  });
});
