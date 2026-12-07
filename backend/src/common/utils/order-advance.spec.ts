import {
  advanceNoteLine,
  advanceTag,
  codToCollect,
  hasAdvance,
  isAdvanceTag,
  legacyAdvanceTags,
} from './order-advance';

describe('codToCollect', () => {
  it('no advance → Shopify outstanding unchanged', () => {
    expect(codToCollect(7498, 7498, null)).toBe(7498);
    expect(codToCollect(7498, 7498, 0)).toBe(7498);
  });
  it('Basic store: Shopify still shows the full amount → balance', () => {
    expect(codToCollect(7498, 7498, 2000)).toBe(5498);
  });
  it('Plus store: Shopify already took the advance → unchanged', () => {
    expect(codToCollect(5498, 7498, 2000)).toBe(5498);
  });
  it('is idempotent', () => {
    const once = codToCollect(7498, 7498, 2000);
    expect(codToCollect(once, 7498, 2000)).toBe(once);
  });
  it('fully paid stays 0; advance ≥ total never goes negative', () => {
    expect(codToCollect(0, 7498, 2000)).toBe(0);
    expect(codToCollect(7498, 7498, 9000)).toBe(0);
  });
  it('Shopify recorded more than the advance → Shopify wins', () => {
    expect(codToCollect(4000, 7498, 2000)).toBe(4000);
  });
  it('item edit raises the total → balance follows', () => {
    expect(codToCollect(8500, 8500, 2000)).toBe(6500);
  });
  it('null outstanding / total pass through', () => {
    expect(codToCollect(null, 7498, 2000)).toBeNull();
    expect(codToCollect(7498, null, 2000)).toBe(7498);
  });
  it('rounds to paisa', () => {
    expect(codToCollect(7498.47, 7498.47, 2000)).toBe(5498.47);
  });
});

describe('advance labels', () => {
  it('tag + detection', () => {
    expect(advanceTag(2000, 'PKR')).toBe('💰 Advance Rs 2000');
    expect(advanceTag(3500.5, 'PKR')).toBe('💰 Advance Rs 3500.50');
    expect(advanceTag(1234567, 'PKR')).not.toContain(',');
    expect(legacyAdvanceTags(3500, 'PKR')).toEqual(['💰 Advance Rs 3', '500']);
    expect(legacyAdvanceTags(500, 'PKR')).toEqual([]);
    expect(isAdvanceTag('💰 Advance Rs 1,500')).toBe(true);
    expect(isAdvanceTag('Confirmed')).toBe(false);
    expect(hasAdvance('2000.00')).toBe(true);
    expect(hasAdvance(null)).toBe(false);
  });
  it('note line', () => {
    expect(advanceNoteLine(2000, 5498, 'PKR')).toBe(
      'Advance Rs 2,000 received (CodesApp). Courier collects Rs 5,498.',
    );
  });
});
