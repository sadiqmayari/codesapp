// The item editor's rules live in the frontend (pure file, no imports).
import {
  buildChanges,
  bundleFromLines,
  cardMoney,
  cardProblem,
  describeChanges,
  isDirty,
  totals,
  type Card,
  type EditLine,
  type EditState,
} from '../../../../../frontend/src/lib/order-edit';

const line = (lineItemId: string, quantity: number, unitPrice: number, discount = 0, locked = 0): EditLine => ({ lineItemId, quantity, unitPrice, discount, locked });
const base = { isNew: false, variantTitle: null, image: null, less: {}, keep: 'bundle' as const, disc: null, stock: null, backorder: false };
const hyd = (o: Partial<Card> = {}): Card => ({ ...base, id: 'hyd', variantId: 'v-hyd', title: 'Hydration', unit: 1499, quantity: 2, parts: null, line: line('L4', 2, 1499), ...o });
const ash = { variantId: 'v-ash', title: 'Ashwagandha', qty: 1, price: 3199, net: 2332.91 };
const mvm = { variantId: 'v-mvm', title: 'Multivitamin Men', qty: 1, price: 1599, net: 1166.09 };
const pro = (o: Partial<Card> = {}): Card => ({
  ...base, id: 'pro', variantId: 'v-pro', title: 'Pro Max', unit: 3499, quantity: 2, line: null,
  parts: [{ ...ash, lines: [line('L1', 2, 2332.91)] }, { ...mvm, lines: [line('L2', 2, 1166.09)] }], ...o,
});
const st = (cards: Card[], o: Partial<EditState> = {}): EditState => ({ cards, orderDisc: { value: '', type: 'percentage' }, shipping: null, ...o });

describe('order item editor', () => {
  it('sends nothing when nothing changed', () => {
    const { changes } = buildChanges(st([pro(), hyd()]));
    expect(isDirty(changes)).toBe(false);
    expect(totals(st([pro(), hyd()])).items).toBe(9996);
  });
  it('one bundle less lowers every part', () => {
    const { changes } = buildChanges(st([pro({ quantity: 1 })]));
    expect(changes.updates.map((u) => [u.lineItemId, u.quantity])).toEqual([['L1', 1], ['L2', 1]]);
    expect(changes.adds).toEqual([]);
  });
  it('one bundle more is added as a new set (Shopify refuses to raise it)', () => {
    const { changes, cardOf } = buildChanges(st([pro({ quantity: 3 })]));
    expect(changes.updates).toEqual([]);
    expect(changes.adds).toEqual([{ variantId: 'v-pro', quantity: 1 }]);
    expect(cardOf['add:0']).toBe('pro');
    expect(cardMoney(pro({ quantity: 3 })).net).toBe(10497);
  });
  it('a set added to a discounted bundle gets no share of the old discount (live #3002709)', () => {
    const duo: Card = {
      ...base, id: 'duo', variantId: 'v-duo', title: 'Ashwagandha Duo', unit: 4799, quantity: 2, line: null,
      parts: [{ variantId: 'v-ash', title: 'Ashwagandha', qty: 2, price: 3199, net: 2399.5, lines: [line('L1', 2, 2399.5, 112.98)] }],
    };
    const { changes } = buildChanges(st([duo]));
    expect(changes).toEqual({ updates: [], adds: [{ variantId: 'v-duo', quantity: 1 }] });
    expect(cardMoney(duo).net).toBe(9485.02);
    // A discount typed now covers the whole card; an order discount still reaches the new set.
    const typed = buildChanges(st([{ ...duo, disc: { value: '100', type: 'fixed' } }])).changes;
    expect([typed.updates[0].discountAmount, typed.adds[0].discountAmount]).toEqual([50, 50]);
    const order = buildChanges(st([duo], { orderDisc: { value: '100', type: 'fixed' } })).changes;
    expect([order.updates[0].discountAmount, order.adds[0].discountAmount]).toEqual([162.98, 50]);
  });
  it('a part taken out at the bundle price', () => {
    const c = pro({ less: { 'v-ash': 1 } });
    expect(cardMoney(c).net).toBe(4665.09);
    expect(buildChanges(st([c])).changes.updates).toEqual([{ lineItemId: 'L1', variantId: 'v-ash', title: 'Ashwagandha', quantity: 1 }]);
  });
  it('a part taken out at shop prices', () => {
    const c = pro({ less: { 'v-ash': 1 }, keep: 'shop' });
    expect(cardMoney(c).net).toBe(5098);
    const { changes } = buildChanges(st([c]));
    expect(changes.updates.map((u) => [u.lineItemId, u.quantity])).toEqual([['L1', 1], ['L2', 1]]);
    expect(changes.adds).toEqual([{ variantId: 'v-mvm', quantity: 1 }]);
  });
  it('completing a broken bundle adds only the missing part', () => {
    const parts = [{ ...ash, lines: [line('L1', 1, 2332.91)] }, { ...mvm, lines: [line('L2', 2, 1166.09)] }];
    expect(bundleFromLines(parts)).toEqual({ quantity: 2, less: { 'v-ash': 1 } });
    const { changes } = buildChanges(st([pro({ parts })]));
    expect(changes.adds).toEqual([{ variantId: 'v-pro', quantity: 1, less: { 'v-mvm': 1 } }]);
  });
  it('10% off a line of two is the whole line amount (the server splits it per unit)', () => {
    const c = hyd({ disc: { value: '10', type: 'percentage' } });
    expect(cardMoney(c).net).toBe(2698.2);
    expect(buildChanges(st([c])).changes.updates[0].discountAmount).toBe(299.8);
  });
  it('a whole-order discount is shared and adds up', () => {
    const s = st([pro(), hyd()], { orderDisc: { value: '500', type: 'fixed' } });
    const { changes } = buildChanges(s);
    expect(Math.round(changes.updates.reduce((a, u) => a + (u.discountAmount ?? 0), 0))).toBe(500);
    expect(totals(s).afterDiscount).toBe(9496);
  });
  it('the saving of a bundle CodesApp added is not a discount to edit', () => {
    const added = pro({
      quantity: 1,
      parts: [{ ...ash, lines: [line('N1', 1, 3199, 866.09)] }, { ...mvm, lines: [line('N2', 1, 1599, 432.91)] }],
    });
    expect(cardMoney(added)).toMatchObject({ gross: 3499, discount: 0, net: 3499 });
    expect(isDirty(buildChanges(st([added])).changes)).toBe(false);
    const { changes } = buildChanges(st([{ ...added, disc: { value: '349.9', type: 'fixed' } }]));
    // saving 866.09 + 10% of 2332.91
    expect(changes.updates[0].discountAmount).toBeCloseTo(1099.38, 1);
  });
  it('an untouched discount follows the quantity and is not sent', () => {
    const c = hyd({ quantity: 1, line: line('L4', 2, 1499, 300) });
    expect(cardMoney(c).discount).toBe(150);
    expect(buildChanges(st([c])).changes.updates[0]).not.toHaveProperty('discountAmount');
  });
  it('clearing a discount is sent as 0', () => {
    const c = hyd({ line: line('L4', 2, 1499, 300), disc: { value: '', type: 'fixed' } });
    expect(buildChanges(st([c])).changes.updates[0].discountAmount).toBe(0);
  });
  it('a coupon stays when the person adds a discount', () => {
    const c = hyd({ line: line('L4', 2, 1499, 200, 200), disc: { value: '100', type: 'fixed' } });
    expect(cardMoney(c)).toMatchObject({ locked: 200, discount: 100, net: 2698 });
    expect(buildChanges(st([c])).changes.updates[0].discountAmount).toBe(300);
  });
  it('stock and full-discount problems', () => {
    const c = hyd({ quantity: 6, stock: 3 });
    expect(cardProblem(c, [hyd()])).toMatchObject({ fix: { quantity: 5 } });
    expect(cardProblem(hyd({ disc: { value: '100', type: 'percentage' } }), [hyd()])).toMatchObject({ fix: { clearDiscount: true } });
  });
  it('describes the changes in plain words', () => {
    const s = st([pro({ less: { 'v-ash': 1 } }), hyd({ quantity: 0 })]);
    expect(describeChanges([pro(), hyd()], s, String).map((x) => x.text)).toEqual(['Pro Max: took out 1 × Ashwagandha', 'Removed Hydration']);
  });
});
