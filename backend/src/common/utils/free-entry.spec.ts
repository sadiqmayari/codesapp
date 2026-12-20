import { freeEntryUntilOf, isFreeType, laterOf, pricingOf } from './free-entry';

describe('free-entry', () => {
  it('reads per-message pricing', () => {
    expect(pricingOf({ type: 'free_entry_point', category: 'referral_conversion', billable: false })).toEqual({
      type: 'free_entry_point',
      category: 'referral_conversion',
    });
    expect(pricingOf({ type: 'regular', category: 'marketing' })).toEqual({ type: 'regular', category: 'marketing' });
    expect(pricingOf(undefined)).toBeNull();
    expect(pricingOf({})).toBeNull();
  });

  it('falls back to billable on old webhooks', () => {
    expect(pricingOf({ billable: true, category: 'marketing' })?.type).toBe('regular');
    expect(pricingOf({ billable: false, category: 'service' })?.type).toBe('free_customer_service');
    expect(pricingOf({ billable: false, category: 'referral_conversion' })?.type).toBe('free_entry_point');
  });

  it('reads the free entry point end only for referral_conversion', () => {
    const secs = Math.floor(Date.now() / 1000) + 3 * 86_400;
    const d = freeEntryUntilOf({ expiration_timestamp: String(secs), origin: { type: 'referral_conversion' } });
    expect(d?.getTime()).toBe(secs * 1000);
    expect(freeEntryUntilOf({ expiration_timestamp: secs, origin: { type: 'service' } })).toBeNull();
    expect(freeEntryUntilOf({ origin: { type: 'referral_conversion' } })).toBeNull();
    expect(freeEntryUntilOf({ expiration_timestamp: 1, origin: { type: 'referral_conversion' } })).toBeNull();
    expect(freeEntryUntilOf(undefined)).toBeNull();
  });

  it('only moves the window later', () => {
    const a = new Date(1_000_000);
    const b = new Date(2_000_000);
    expect(laterOf(null, b)).toBe(b);
    expect(laterOf(a, b)).toBe(b);
    expect(laterOf(b, a)).toBeNull();
    expect(laterOf(b, b)).toBeNull();
    expect(laterOf(a, null)).toBeNull();
  });

  it('labels free vs charged', () => {
    expect(isFreeType('regular')).toBe(false);
    expect(isFreeType('free_entry_point')).toBe(true);
    expect(isFreeType('free_customer_service')).toBe(true);
    expect(isFreeType(null)).toBeNull();
  });
});
