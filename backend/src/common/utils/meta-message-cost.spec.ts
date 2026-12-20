import {
  DEFAULT_MESSAGE_RATES_USD,
  normalizeRatesInput,
  rateKeyOf,
  resolveRates,
  summarizeCost,
} from './meta-message-cost';

describe('meta-message-cost', () => {
  it('reads rates with defaults for bad values', () => {
    expect(resolveRates(null)).toEqual(DEFAULT_MESSAGE_RATES_USD);
    expect(resolveRates('nope')).toEqual(DEFAULT_MESSAGE_RATES_USD);
    expect(resolveRates('{"service":0.02,"marketing":-1}')).toEqual({
      ...DEFAULT_MESSAGE_RATES_USD,
      service: 0.02,
    });
  });

  it('validates edits', () => {
    const next = normalizeRatesInput({ utility: '0.012', service: '' }, DEFAULT_MESSAGE_RATES_USD);
    expect(next.utility).toBe(0.012);
    expect(next.service).toBe(DEFAULT_MESSAGE_RATES_USD.service);
    expect(() => normalizeRatesInput({ marketing: 5 }, DEFAULT_MESSAGE_RATES_USD)).toThrow();
    expect(() => normalizeRatesInput(null, DEFAULT_MESSAGE_RATES_USD)).toThrow();
  });

  it('maps categories to rate rows', () => {
    expect(rateKeyOf('marketing_lite')).toBe('marketing');
    expect(rateKeyOf('group_marketing')).toBe('marketing');
    expect(rateKeyOf('authentication-international')).toBe('authentication');
    expect(rateKeyOf('authentication_international')).toBe('authentication');
    expect(rateKeyOf('group_utility')).toBe('utility');
    expect(rateKeyOf('service')).toBe('service');
    expect(rateKeyOf('referral_conversion')).toBeNull();
    expect(rateKeyOf(null)).toBeNull();
  });

  it('sums charged and free messages', () => {
    const s = summarizeCost(
      [
        { type: 'regular', category: 'service', n: 4 },
        { type: 'regular', category: 'utility', n: 3 },
        { type: 'regular', category: 'marketing', n: 1 },
        { type: 'free_entry_point', category: 'referral_conversion', n: 2 },
        { type: 'free_customer_service', category: 'service', n: 5 },
        { type: null, category: null, n: 9 },
      ],
      DEFAULT_MESSAGE_RATES_USD,
    );
    expect(s.charged).toBe(8);
    expect(s.free).toBe(7);
    expect(s.freeAdWindow).toBe(2);
    expect(s.freeAllowance).toBe(5);
    expect(s.costUsd).toBe(0.1523); // 4×0.015 + 3×0.015 + 0.0473
    expect(s.byCategory.map((c) => c.category)).toEqual(['marketing', 'utility', 'service', 'other']);
    expect(s.byCategory.find((c) => c.category === 'service')).toMatchObject({ charged: 4, free: 5, costUsd: 0.06 });
  });
});
