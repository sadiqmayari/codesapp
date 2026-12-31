import { hidesProfit, stripProfit, usesProfit } from './profit';

describe('profit filter', () => {
  it('only the marketer without the extra right is filtered', () => {
    expect(hidesProfit({ role: 'marketer', access: { permissions: ['growth.view'] } })).toBe(true);
    expect(hidesProfit({ role: 'marketer', access: null })).toBe(true);
    expect(hidesProfit({ role: 'marketer', access: { permissions: ['growth.profit'] } })).toBe(false);
    expect(hidesProfit({ role: 'admin', access: { permissions: [] } })).toBe(false);
  });
  it('takes profit out of an overview and keeps the rest', () => {
    const o = {
      kpis: { net: { value: 5 }, cogs: { value: 2 }, netProfit: { value: 1 }, breakEvenRoas: { value: 2 } },
      waterfall: [
        { label: 'Net sales', value: 5, kind: 'total' }, { label: 'COGS', value: -2, kind: 'delta' },
        { label: 'Ad spend', value: -1, kind: 'delta' }, { label: 'Contribution profit', value: 1, kind: 'total' },
      ],
      at: new Date(0),
    };
    const s = stripProfit(o);
    expect(Object.keys(s.kpis)).toEqual(['net', 'breakEvenRoas']);
    expect(s.waterfall.map((w) => w.label)).toEqual(['Net sales', 'Ad spend']);
    expect(s.at).toBe(o.at);
    expect(o.kpis.cogs.value).toBe(2); // the cached original is untouched
  });
  it('takes profit columns out of a table, not a creative list called fees', () => {
    const t = { columns: [{ id: 'net', format: 'money' }, { id: 'adProfit', format: 'money' }], rows: [{ values: { net: 1, adProfit: 9 } }] };
    expect(stripProfit(t)).toEqual({ columns: [{ id: 'net', format: 'money' }], rows: [{ values: { net: 1 } }] });
    expect(stripProfit([{ id: 'fees', name: 'Fees', words: [] }])).toHaveLength(1);
  });
  it('finds profit in metrics, conditions, sort and steps', () => {
    expect(usesProfit({ metrics: ['net', 'cogs'] })).toBe(true);
    expect(usesProfit({ metrics: ['net'], having: [{ metric: 'adProfit', op: '<', value: 0 }] })).toBe(true);
    expect(usesProfit({ metrics: ['net'], sort: { metric: 'grossMargin' } })).toBe(true);
    expect(usesProfit([{ title: 'x', spec: { metrics: ['netProfit'] } }])).toBe(true);
    expect(usesProfit({ metrics: ['roas'], having: [{ metric: 'spend', op: '>', value: 1 }], by: ['ad'] })).toBe(false);
  });
});
