import { buildQueries, computeMetric, dimKey, ExploreError, finish, mergeRows, normalizeSpec, prevRange, sourcesFor } from './explore';
import { ProposalError, sanitizeProposal, startsSpend } from './proposal';

const base = { from: '2026-11-01', to: '2026-11-30' };

describe('normalizeSpec', () => {
  it('rejects unknown metrics and breakdowns', () => {
    expect(() => normalizeSpec({ ...base, metrics: ['nope'] })).toThrow(ExploreError);
    expect(() => normalizeSpec({ ...base, metrics: ['net'], by: ['color' as never] })).toThrow(/Unknown breakdown/);
  });
  it('refuses a breakdown a metric source does not have', () => {
    expect(() => normalizeSpec({ ...base, metrics: ['spend'], by: ['city'] })).toThrow(/City/);
    expect(() => normalizeSpec({ ...base, metrics: ['net'], by: ['campaign'] })).toThrow(/attributed/);
    expect(() => normalizeSpec({ ...base, metrics: ['blendedRoas'], by: ['ad'] })).toThrow();
  });
  it('allows ROAS by ad and returns by city per campaign', () => {
    expect(normalizeSpec({ ...base, metrics: ['roas', 'spend'], by: ['ad'] }).by).toEqual(['ad']);
    expect(normalizeSpec({ ...base, metrics: ['attrReturnRate'], by: ['campaign', 'city'] }).by).toEqual(['campaign', 'city']);
  });
  it('one time breakdown, ≤ 2 years, defaults', () => {
    expect(() => normalizeSpec({ ...base, metrics: ['net'], by: ['day', 'month'] })).toThrow(/one time/);
    expect(() => normalizeSpec({ from: '2023-01-01', to: '2026-01-01', metrics: ['net'] })).toThrow(/2 years/);
    const s = normalizeSpec({ ...base, metrics: ['roas'], limit: 9999, model: 'bogus', win: 3 });
    expect(s.limit).toBe(200);
    expect(s.model).toBe('last');
    expect(s.win).toBe(28);
  });
  it('sources follow metrics, sort and conditions', () => {
    expect(sourcesFor({ metrics: ['roas'] })).toEqual(['ads', 'attributed']);
    expect(sourcesFor({ metrics: ['net'], having: [{ metric: 'spend', op: '>', value: 1 }] })).toEqual(['orders', 'ads']);
  });
});

describe('buildQueries', () => {
  it('binds every value and fixes the company', () => {
    const s = normalizeSpec({ ...base, metrics: ['roas'], by: ['ad'], filters: [{ dim: 'platform', values: ["meta' OR 1=1"] }], storeId: 4 });
    const qs = buildQueries(7, s, base, [3, 9]);
    expect(qs.map((q) => q.source)).toEqual(['ads', 'attributed']);
    for (const q of qs) {
      expect(q.sql).not.toContain('OR 1=1');
      expect(q.params.co).toEqual(['Int32', 7]);
    }
    expect(qs[0].sql).toContain('i.account_id IN (3,9)');
    expect(qs[1].sql).toContain('f.store_id = :store');
    expect(qs[1].params.model).toEqual(['String', 'last']);
  });
  it('empty account scope matches nothing', () => {
    const s = normalizeSpec({ ...base, metrics: ['spend'] });
    expect(buildQueries(1, s, base, [])[0].sql).toContain('1 = 0');
  });
});

describe('merge + finish', () => {
  it('buckets days into weeks and joins sources, missing source = 0', () => {
    const s = normalizeSpec({ ...base, metrics: ['roas', 'spend', 'attrNet'], by: ['week'] });
    const cur = mergeRows(s, {
      ads: [{ d0: '2026-11-02', spend: 100 }, { d0: '2026-11-03', spend: 100 }, { d0: '2026-11-10', spend: 50 }],
      attributed: [{ d0: '2026-11-02', net: 600 }],
    });
    const out = finish(s, cur, null);
    expect(out.rows).toHaveLength(2);
    expect(out.rows[0].keys).toEqual(['2026-W45']);
    expect(out.rows[0].values.roas).toBe(3);
    expect(out.rows[1].values.roas).toBe(0);
    expect(out.total.values.spend).toBe(250);
    expect(out.total.values.roas).toBe(2.4);
  });
  it('having, sort, limit and compare', () => {
    const s = normalizeSpec({ ...base, metrics: ['spend'], by: ['campaign'], having: [{ metric: 'spend', op: '>=', value: 20 }], sort: { metric: 'spend', dir: 'asc' }, limit: 1, compare: 'prev' });
    const cur = mergeRows(s, { ads: [{ d0: 'a', spend: 10 }, { d0: 'b', spend: 30 }, { d0: 'c', spend: 20 }] });
    const prev = mergeRows(s, { ads: [{ d0: 'c', spend: 5 }] });
    const out = finish(s, cur, prev);
    expect(out.matched).toBe(2);
    expect(out.truncated).toBe(true);
    expect(out.rows[0].keys).toEqual(['c']);
    expect(out.rows[0].prev?.spend).toBe(5);
    expect(out.total.values.spend).toBe(60);
  });
  it('ratios divide by zero safely', () => {
    expect(computeMetric('returnRate', {})).toBeNull();
    expect(computeMetric('returnRate', { 'o.rto': 1, 'o.delivered': 3 })).toBe(25);
  });
  it('dim keys', () => {
    expect(dimKey('weekday', '2026-11-30')).toBe('0'); // Monday
    expect(dimKey('customer_type', 1)).toBe('new');
    expect(dimKey('month', new Date('2026-11-05T00:00:00Z'))).toBe('2026-11');
    expect(prevRange('2026-11-01', '2026-11-30')).toEqual({ from: '2026-10-02', to: '2026-10-31' });
  });
});

describe('sanitizeProposal', () => {
  it('accepts scale and patch', () => {
    const c = sanitizeProposal([
      { kind: 'scale', campaignId: '123', pct: 20 },
      { kind: 'patch', level: 'ad', entityId: '456', patch: { status: 'PAUSED' } },
    ]);
    expect(c).toHaveLength(2);
    expect(startsSpend(c)).toBe(false);
    expect(startsSpend(sanitizeProposal([{ kind: 'patch', level: 'adset', entityId: '9', patch: { status: 'ACTIVE' } }]))).toBe(true);
  });
  it('refuses big steps, bad fields, duplicates and ad budgets', () => {
    expect(() => sanitizeProposal([{ kind: 'scale', campaignId: '1', pct: 300 }])).toThrow(ProposalError);
    expect(() => sanitizeProposal([{ kind: 'patch', level: 'ad', entityId: '1', patch: { dailyBudget: 100 } }])).toThrow(/Nothing to change/);
    expect(() => sanitizeProposal([{ kind: 'patch', level: 'campaign', entityId: '1', patch: { dailyBudget: -5 } }])).toThrow(/above zero/);
    expect(() => sanitizeProposal([{ kind: 'scale', campaignId: '1', pct: 10 }, { kind: 'scale', campaignId: '1', pct: 10 }])).toThrow(/once/);
    expect(() => sanitizeProposal([])).toThrow();
    expect(() => sanitizeProposal(Array.from({ length: 11 }, (_, i) => ({ kind: 'scale', campaignId: String(i + 1), pct: 10 })))).toThrow(/At most/);
  });
});
