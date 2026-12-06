import { editDiscountPct, manualDiscountPct } from './discount-limit';

const V1 = 'gid://shopify/ProductVariant/1';
const V2 = 'gid://shopify/ProductVariant/2';
const prices = new Map([
  [V1, 9500],
  [V2, 3200],
]);

describe('manualDiscountPct', () => {
  it('uses store prices for a fixed discount on a catalogue line (no client price)', () => {
    const pct = manualDiscountPct(
      { lineItems: [{ variantId: V1, quantity: 1, discount: { type: 'fixed_amount', value: 4000 } }] },
      prices,
    );
    expect(Math.round(pct)).toBe(42);
  });

  it('counts a locked price as a discount outside an abandoned cart', () => {
    const pct = manualDiscountPct({ lineItems: [{ variantId: V2, quantity: 1, lockUnitPrice: 0 }] }, prices);
    expect(pct).toBe(100);
  });

  it('allows a cart price lock on an abandoned-cart order', () => {
    const pct = manualDiscountPct(
      { source: 'abandoned_cart', lineItems: [{ variantId: V2, quantity: 1, lockUnitPrice: 2800 }] },
      prices,
    );
    expect(pct).toBe(0);
  });

  it('checks an order-level fixed discount against the order value', () => {
    const pct = manualDiscountPct(
      {
        lineItems: [
          { variantId: V1, quantity: 1 },
          { variantId: V2, quantity: 1 },
        ],
        orderDiscount: { type: 'fixed_amount', value: 1270 },
      },
      prices,
    );
    expect(Math.round(pct)).toBe(10);
  });

  it('percentage discounts pass through', () => {
    expect(
      manualDiscountPct({ lineItems: [{ variantId: V1, quantity: 2, discount: { type: 'percentage', value: 8 } }] }, prices),
    ).toBe(8);
  });

  it('treats a fixed discount on an unpriceable line as 100%', () => {
    expect(
      manualDiscountPct({ lineItems: [{ variantId: 'gid://x', quantity: 1, discount: { type: 'fixed_amount', value: 50 } }] }, new Map()),
    ).toBe(100);
  });
});

describe('editDiscountPct', () => {
  it('measures an absolute line discount against the store price', () => {
    expect(Math.round(editDiscountPct([{ variantId: V1, quantity: 1, discountAmount: 950 }], prices))).toBe(10);
  });
  it('is 0 with no discounts', () => {
    expect(editDiscountPct([{ variantId: V1, quantity: 3 }], prices)).toBe(0);
  });
});
