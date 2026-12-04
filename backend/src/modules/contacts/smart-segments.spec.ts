import { Prisma } from '@prisma/client';
import {
  computeThresholds,
  customerPresets,
  mergeSegTags,
  percentile,
  productKeyOf,
  productPresets,
  resolveSegmentSettings,
  resolveThresholds,
  segmentTag,
  stripManualSegTags,
} from './smart-segments';
import { contactWhereSql, pickPurchase } from './contact-query';

const sqlText = (s: Prisma.Sql) => s.sql.replace(/\s+/g, ' ');

describe('thresholds', () => {
  it('percentile is nearest-rank', () => {
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBe(9);
    expect(percentile([], 0.5)).toBeNull();
  });

  it('no VIP until 10 buyers', () => {
    const t = computeThresholds({ ltvs: [100, 200, 300], repeatGaps: [], currency: 'PKR' });
    expect(t.vipLtv).toBeNull();
    expect(t.buyers).toBe(3);
  });

  it('VIP = top 25% under 50 buyers, top 10% from 50, rounded', () => {
    const small = computeThresholds({ ltvs: Array.from({ length: 20 }, (_, i) => (i + 1) * 1000), repeatGaps: [], currency: 'PKR' });
    expect(small.vipLtv).toBe(15000);
    const big = computeThresholds({ ltvs: Array.from({ length: 100 }, (_, i) => (i + 1) * 1000 + 37), repeatGaps: [], currency: 'PKR' });
    expect(big.vipLtv).toBe(90000);
  });

  it('at risk = 2× median gap, floors 45 / lost ≥ 120', () => {
    const t = computeThresholds({ ltvs: [], repeatGaps: [10, 20, 30], currency: null });
    expect(t.atRiskDays).toBe(45);
    expect(t.lostDays).toBe(120);
    const t2 = computeThresholds({ ltvs: [], repeatGaps: [40, 50, 60], currency: null });
    expect(t2.atRiskDays).toBe(100);
    expect(t2.lostDays).toBe(200);
  });

  it('overrides win and at-risk stays before lost', () => {
    const s = resolveSegmentSettings({
      overrides: { vipLtv: 5000, atRiskDays: 300, lostDays: 100, junk: 1, newDays: 'x' },
      computed: computeThresholds({ ltvs: [], repeatGaps: [], currency: null }),
    });
    const t = resolveThresholds(s);
    expect(t.vipLtv).toBe(5000);
    expect(t.atRiskDays).toBe(300);
    expect(t.lostDays).toBe(330);
    expect(t.newDays).toBe(30);
  });

  it('settings default to on', () => {
    const s = resolveSegmentSettings(null);
    expect(s.enabled).toBe(true);
    expect(s.autoTags).toBe(true);
    expect(s.computed).toBeNull();
  });
});

describe('presets', () => {
  const t = { vipLtv: 20000, atRiskDays: 60, lostDays: 180, newDays: 30, highReturnRate: 50 };

  it('customer presets include VIP only with a threshold', () => {
    expect(customerPresets(t, 'PKR').map((p) => p.key)).toContain('vip');
    expect(customerPresets({ ...t, vipLtv: null }, 'PKR').map((p) => p.key)).not.toContain('vip');
    const atRisk = customerPresets(t, 'PKR').find((p) => p.key === 'at_risk')!;
    expect(atRisk.filter).toEqual({ ordersMin: 2, noOrderForDays: 60, lastOrderWithinDays: 180 });
  });

  it('product presets: top sellers, re-buyers, cross-sell, categories', () => {
    const out = productPresets({
      products: [
        { key: 'gid://shopify/Product/1', title: 'Oud', buyers: 50, repeatBuyers: 12 },
        { key: 'gid://shopify/Product/2', title: 'Musk', buyers: 30, repeatBuyers: 2 },
        { key: 't:tiny', title: 'Tiny', buyers: 3, repeatBuyers: 0 },
      ],
      categories: [{ category: 'Perfume', buyers: 70 }, { category: 'Gift', buyers: 2 }],
      pair: { a: 'gid://shopify/Product/1', aTitle: 'Oud', b: 'gid://shopify/Product/2', bTitle: 'Musk', together: 15 },
    });
    const names = out.map((p) => p.name);
    expect(names).toEqual(['Bought Oud', 'Re-buyers · Oud', 'Bought Musk', 'Bought Oud, not Musk', 'Perfume fans']);
    expect(out.every((p) => p.key.length <= 64)).toBe(true);
    expect(out[1].filter).toEqual({ boughtProducts: ['gid://shopify/Product/1'], productOrdersMin: 2 });
  });
});

describe('segment tags', () => {
  it('segmentTag caps at 50 chars', () => {
    expect(segmentTag('VIP customers')).toBe('seg: VIP customers');
    expect(segmentTag('x'.repeat(80)).length).toBe(50);
  });

  it('mergeSegTags keeps other tags, no-op when equal (case-insensitive)', () => {
    expect(mergeSegTags(['vip', 'seg: VIP customers'], ['seg: VIP customers'])).toBeNull();
    expect(mergeSegTags(['From Ad', 'seg: Lost customers'], ['seg: VIP customers'])).toEqual(['From Ad', 'seg: VIP customers']);
    expect(mergeSegTags(['a', 'seg: Old'], [])).toEqual(['a']);
  });

  it('stripManualSegTags drops typed segment tags but keeps existing ones', () => {
    expect(stripManualSegTags(['a', 'seg: VIP customers', 'seg: Fake'], ['seg: VIP customers'])).toEqual(['a', 'seg: VIP customers']);
  });

  it('productKeyOf prefers the gid, falls back to the title', () => {
    expect(productKeyOf('gid://shopify/Product/9', 'X')).toBe('gid://shopify/Product/9');
    expect(productKeyOf(null, '  Oud   Wood ')).toBe('t:oud wood');
    expect(productKeyOf(null, '')).toBe('');
  });
});

describe('purchase filter SQL', () => {
  it('order conditions go into one registry EXISTS', () => {
    const s = sqlText(contactWhereSql(1, { ordersMin: 2, ltvMin: 5000, noOrderForDays: 60 }));
    expect(s).toContain('EXISTS (SELECT 1 FROM customers cu');
    expect(s).toContain('cu.orders_count >=');
    expect(s).toContain('cu.total_order_value >=');
    expect(s).toContain('cu.last_order_at <');
    expect(s).toContain("REPLACE(contacts.phone, '+', '')");
  });

  it('ordersMax / hasOrders:false include people who never ordered', () => {
    expect(sqlText(contactWhereSql(1, { ordersMax: 1 }))).toContain('NOT EXISTS (SELECT 1 FROM customers cu');
    expect(sqlText(contactWhereSql(1, { hasOrders: false }))).toContain('cu.orders_count > 0');
  });

  it('products: any = one IN, all = one EXISTS each, not = NOT EXISTS', () => {
    const any = sqlText(contactWhereSql(1, { boughtProducts: ['a', 'b'] }));
    expect(any.match(/FROM customer_products cp/g)!.length).toBe(1);
    const all = sqlText(contactWhereSql(1, { boughtProducts: ['a', 'b'], productMode: 'all' }));
    expect(all.match(/FROM customer_products cp/g)!.length).toBe(2);
    expect(sqlText(contactWhereSql(1, { notBoughtProducts: ['a'] }))).toContain('NOT EXISTS (SELECT 1 FROM customer_products cp');
    expect(sqlText(contactWhereSql(1, { boughtCategories: ['P'], categoryUnitsMin: 2 }))).toContain('SUM(cp.units)');
  });

  it('no purchase fields = no extra SQL', () => {
    expect(sqlText(contactWhereSql(1, {}))).not.toContain('customers cu');
  });

  it('pickPurchase copies only set purchase fields', () => {
    expect(pickPurchase({ ordersMin: 2, boughtProducts: [], tags: ['x'], fromAd: false })).toEqual({ ordersMin: 2, fromAd: false });
  });
});
