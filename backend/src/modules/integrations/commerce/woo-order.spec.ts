import { isWooDraft, parseWooGid, priceWooLines, unpricedLines, wooAdminUrl, wooIsPaid, wooMirrorLines, wooOrderMoney } from './woo-order';

const prices = new Map([['16', 2490], ['31', 700]]);

describe('priceWooLines', () => {
  it('prices catalogue lines from the store', () => {
    expect(priceWooLines([{ variantId: '31', quantity: 2 }], prices)).toMatchObject({ subtotal: 1400, net: 1400 });
  });
  it('applies a percentage order discount', () => {
    const r = priceWooLines([{ variantId: '16', quantity: 1 }], prices, { type: 'percentage', value: 10 });
    expect(r).toMatchObject({ subtotal: 2490, discount: 249, net: 2241 });
    expect(r.lines[0]).toMatchObject({ original: 2490, final: 2241 });
  });
  it('applies line discounts then a fixed one, and the parts add up', () => {
    const r = priceWooLines(
      [
        { variantId: '16', quantity: 1, discount: { type: 'percentage', value: 10 } },
        { variantId: '31', quantity: 3, discount: { type: 'fixed', value: 100 } },
      ],
      prices,
      { type: 'fixed', value: 333.33 },
    );
    expect(r.subtotal).toBe(4241);
    expect(r.net).toBe(3907.67);
    expect(Math.round(r.lines.reduce((s, l) => s + l.final, 0) * 100) / 100).toBe(3907.67);
  });
  it('honours a lower abandoned-cart price only', () => {
    expect(priceWooLines([{ variantId: '31', quantity: 2, lockUnitPrice: 600 }], prices).net).toBe(1200);
    expect(priceWooLines([{ variantId: '31', quantity: 2, lockUnitPrice: 900 }], prices).net).toBe(1400);
  });
  it('never goes below zero', () => {
    expect(priceWooLines([{ variantId: '31', quantity: 1 }], prices, { type: 'fixed', value: 9999 }).net).toBe(0);
  });
  it('reports lines with no known price', () => {
    expect(unpricedLines([{ variantId: '99', quantity: 1 }, { title: 'x', quantity: 1 }], prices)).toHaveLength(1);
  });
});

describe('mirror mapping', () => {
  const li = { name: 'Cotton Kurta - M', parent_name: 'Cotton Kurta', product_id: 14, variation_id: 16, quantity: 2, subtotal: '4980', total: '4482', sku: 'WT-001-M' };
  it('maps a variation line to the listing id and titles', () => {
    expect(wooMirrorLines(4, [li])[0]).toEqual({
      title: 'Cotton Kurta', variantTitle: 'M', quantity: 2, sku: 'WT-001-M',
      variantId: 'woo://4/item/16', price: '2490', lineDiscount: 498,
    });
  });
  it('maps a simple product', () => {
    expect(wooMirrorLines(4, [{ name: 'A - B', product_id: 31, variation_id: 0, quantity: 1, subtotal: '700', total: '700' }])[0])
      .toMatchObject({ title: 'A - B', variantTitle: null, variantId: 'woo://4/item/31' });
  });
  it('splits order money, counting a negative fee as a discount', () => {
    expect(wooOrderMoney({ line_items: [li], fee_lines: [{ total: '-100' }], shipping_total: '200', total_tax: '0' }))
      .toEqual({ subtotalPrice: 4382, totalDiscounts: 598, totalShipping: 200, totalTax: 0 });
  });
  it('knows checkout drafts', () => {
    expect(isWooDraft('checkout-draft')).toBe(true);
    expect(isWooDraft('processing')).toBe(false);
  });
});

describe('paid and links', () => {
  const done = { payment_method: 'cod', date_paid: '2026-12-29T00:00:00' };
  it('does not call a COD order paid while the courier holds the cash', () => {
    expect(wooIsPaid(done, { courierType: 'trax', settled: false })).toBe(false);
    expect(wooIsPaid(done, { courierType: 'trax', settled: true })).toBe(true);
    expect(wooIsPaid(done, { courierType: 'manual', settled: true })).toBe(true);
    expect(wooIsPaid(done, null)).toBe(true);
  });
  it('counts a real payment and the CodesApp mark', () => {
    expect(wooIsPaid({ payment_method: 'bacs', date_paid: 'x' }, { courierType: 'trax', settled: false })).toBe(true);
    expect(wooIsPaid({ payment_method: 'cod', meta_data: [{ key: '_codesapp_paid', value: 'yes' }] }, null)).toBe(true);
    expect(wooIsPaid({ payment_method: 'cod' }, null)).toBe(false);
  });
  it('parses gids and builds the admin link', () => {
    expect(parseWooGid('woo://4/50')).toEqual({ storeId: 4, orderId: '50' });
    expect(parseWooGid('gid://shopify/Order/1')).toBeNull();
    expect(wooAdminUrl('https://a.pk/', 'woo://4/50')).toBe('https://a.pk/wp-admin/post.php?post=50&action=edit');
  });
});
