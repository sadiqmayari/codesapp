import {
  bundlesOnOrder,
  currentItemsMoney,
  friendlyEditError,
  isEditableDiscount,
  matchAddedBundles,
  parseStoredBundles,
  perUnitDiscount,
  planLineDiscount,
  priceBundleParts,
  productSearchTerms,
} from './order-edit';

const part = (variantId: string, qty: number, price: number) => ({ variantId, title: variantId, qty, price });
const total = (ps: Array<{ net: number; qty: number }>) => Math.round(ps.reduce((s, p) => s + p.net * p.qty, 0) * 100) / 100;

describe('perUnitDiscount (live bug: #3002709)', () => {
  it('splits a line discount over its units', () => {
    expect(perUnitDiscount(299.8, 2)).toBe(149.9);
    expect(perUnitDiscount(300, 3)).toBe(100);
    expect(perUnitDiscount(300, 1)).toBe(300);
  });
  it('is 0 for nothing to take off', () => {
    expect(perUnitDiscount(0, 2)).toBe(0);
    expect(perUnitDiscount(50, 0)).toBe(0);
  });
});

describe('priceBundleParts', () => {
  it('Kids Duo: 2 of the same part cost the bundle price', () => {
    const p = priceBundleParts(4649, [part('kids', 2, 2499)]);
    expect(p[0].net).toBe(2324.5);
    expect(total(p)).toBe(4649);
  });
  it('Pro Max splits like Shopify does at checkout', () => {
    const p = priceBundleParts(3499, [part('ash', 1, 3199), part('mvm', 1, 1599)]);
    expect(p.map((x) => x.net)).toEqual([2332.91, 1166.09]);
  });
  it('three parts add up exactly', () => {
    const p = priceBundleParts(4444, [part('k', 1, 2499), part('m', 1, 1599), part('w', 1, 1599)]);
    expect(total(p)).toBe(4444);
  });
  it('mixed quantities: the leftover goes where it fits', () => {
    const p = priceBundleParts(1000, [part('a', 2, 333), part('b', 1, 777)]);
    expect(total(p)).toBe(1000);
  });
  it('never charges more than the parts cost', () => {
    const p = priceBundleParts(5000, [part('a', 1, 1000)]);
    expect(p[0].net).toBe(1000);
  });
});

describe('planLineDiscount', () => {
  const own = { applicationId: 'm1', amount: 100, editable: true };
  const coupon = { applicationId: 'c1', amount: 200, editable: false };
  it('adds, updates and clears', () => {
    expect(planLineDiscount(300, 2, 2, [])).toMatchObject({ set: 150, update: null, remove: [] });
    expect(planLineDiscount(300, 2, 2, [own])).toMatchObject({ set: 150, update: 'm1', remove: [] });
    expect(planLineDiscount(0, 2, 2, [own])).toMatchObject({ set: 0, update: null, remove: ['m1'] });
  });
  it('folds several manual discounts into one', () => {
    expect(planLineDiscount(50, 1, 1, [own, { ...own, applicationId: 'm2' }])).toMatchObject({ set: 50, update: 'm1', remove: ['m2'] });
  });
  it('a coupon stays and only the rest is manual', () => {
    expect(planLineDiscount(300, 2, 2, [coupon])).toMatchObject({ set: 50, problem: null });
    expect(planLineDiscount(200, 2, 2, [coupon])).toMatchObject({ set: 0, problem: null });
    expect(planLineDiscount(0, 2, 2, [coupon]).problem).toMatch(/coupon/);
  });
  it('a coupon follows the quantity', () => {
    expect(planLineDiscount(100, 1, 2, [coupon])).toMatchObject({ set: 0, problem: null });
  });
  it('only manual line discounts are editable', () => {
    expect(isEditableDiscount('CalculatedManualDiscountApplication', 'EXPLICIT')).toBe(true);
    expect(isEditableDiscount('ManualDiscountApplication', 'ALL')).toBe(false);
    expect(isEditableDiscount('CalculatedDiscountCodeApplication', 'ALL')).toBe(false);
  });
});

describe('matchAddedBundles', () => {
  it('links new lines to the bundle that added them', () => {
    const p = priceBundleParts(3499, [part('ash', 1, 3199), part('mvm', 1, 1599)]);
    const b = { key: 'b0', variantId: 'pro', title: 'Pro Max', price: 3499 };
    const out = matchAddedBundles(
      [
        { variantId: 'ash', quantity: 1, bundle: { ...b, part: p[0] } },
        { variantId: 'mvm', quantity: 1, bundle: { ...b, part: p[1] } },
        { variantId: 'ash', quantity: 1 },
      ],
      [
        { id: 'L1', variantId: 'ash', quantity: 1 },
        { id: 'L2', variantId: 'mvm', quantity: 1 },
        { id: 'L3', variantId: 'ash', quantity: 1 },
      ],
    );
    expect(out).toHaveLength(1);
    expect(out[0].parts.map((x) => x.lineItemId)).toEqual(['L1', 'L2']);
    expect(parseStoredBundles(JSON.parse(JSON.stringify(out)))).toEqual(out);
    expect(parseStoredBundles(null)).toEqual([]);
  });
});

describe('words', () => {
  it('search ignores symbols', () => {
    expect(productSearchTerms('Ashwagandha - Mens Formula')).toBe('ashwagandha* mens* formula*');
    expect(productSearchTerms('Yummy Gummy | Pro Max')).toBe('yummy* gummy* pro* max*');
    expect(productSearchTerms('Vitamin D3+K2')).toBe('vitamin* d3+k2*');
    expect(productSearchTerms('sku:231')).toBe('sku:231');
    expect(productSearchTerms(' - ')).toBe('');
  });
  it('explains what Shopify refused', () => {
    expect(friendlyEditError("The quantity of an item in a bundle can't be increased. Add a new product instead.")).toMatch(/new item/);
  });
});

describe('bundlesOnOrder', () => {
  const g = { id: 'G1', title: 'Pro Max', quantity: 2, variantId: 'pro' };
  const line = (lineItemId: string, variantId: string, quantity: number, unitPrice: number, group: typeof g | null = null) => ({
    lineItemId, variantId, title: variantId, quantity, originalQuantity: 2, unitPrice, shopPrice: unitPrice, group,
  });
  const stored = {
    key: 'x', variantId: 'pro', title: 'Pro Max', price: 3499,
    parts: [
      { variantId: 'ash', title: 'ash', qty: 1, price: 3199, net: 2332.91, lineItemId: 'N1' },
      { variantId: 'mvm', title: 'mvm', qty: 1, price: 1599, net: 1166.09, lineItemId: 'N2' },
    ],
  };
  it("reads Shopify's group and its price", () => {
    const [b] = bundlesOnOrder([line('L1', 'ash', 2, 2332.91, g), line('L2', 'mvm', 2, 1166.09, g)], []);
    expect(b).toMatchObject({ title: 'Pro Max', price: 3499 });
    expect(b.parts.map((p) => p.qty)).toEqual([1, 1]);
  });
  it('joins the set CodesApp added to the same bundle', () => {
    const out = bundlesOnOrder(
      [line('L1', 'ash', 2, 2332.91, g), line('L2', 'mvm', 2, 1166.09, g), line('N1', 'ash', 1, 3199), line('N2', 'mvm', 1, 1599)],
      [stored],
    );
    expect(out).toHaveLength(1);
    expect(out[0].parts[0].lines.map((l) => l.lineItemId)).toEqual(['L1', 'N1']);
  });
  it('drops a bundle that was removed', () => {
    expect(bundlesOnOrder([line('L1', 'ash', 0, 2332.91, g), line('L2', 'mvm', 0, 1166.09, g)], [stored])).toEqual([]);
  });
});

describe('currentItemsMoney', () => {
  it('adds up after an edit (#3002709)', () => {
    const m = currentItemsMoney(
      [
        { quantity: 2, unitPrice: 2399.5, discounts: [] },
        { quantity: 2, unitPrice: 1499, discounts: [] },
        { quantity: 1, unitPrice: 2499, discounts: [{ label: 'Discount', amount: 549.63 }] },
        { quantity: 1, unitPrice: 1599, discounts: [{ label: 'Discount', amount: 351.68 }] },
        { quantity: 1, unitPrice: 1599, discounts: [{ label: 'Discount', amount: 351.69 }] },
      ],
      12241,
    );
    expect(m).toEqual({ gross: 13494, discountTotal: 1253, discounts: [{ label: 'Discount', amount: 1253 }] });
  });
});
