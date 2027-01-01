import { currentOrOriginal, discountOnUnits, effectiveQty, liveLines, mirrorLines } from './order-lines';

describe('order lines — effective quantity', () => {
  it('uses currentQuantity (GraphQL) over the original quantity', () => {
    expect(effectiveQty({ quantity: 2, currentQuantity: 1 })).toBe(1);
    expect(effectiveQty({ quantity: 2, currentQuantity: 0 })).toBe(0);
  });
  it('uses current_quantity (REST webhook) over quantity', () => {
    expect(effectiveQty({ quantity: 3, current_quantity: 0 })).toBe(0);
    expect(effectiveQty({ quantity: 3, current_quantity: '2' })).toBe(2);
  });
  it('falls back to quantity, then 1 for legacy rows', () => {
    expect(effectiveQty({ quantity: 4 })).toBe(4);
    expect(effectiveQty({})).toBe(1);
    expect(effectiveQty(null)).toBe(0);
  });
  it('a discount counts only the units still on the line (live #3002709)', () => {
    // 4 ordered, 1 taken out: Shopify still reports the discount of all 4.
    expect(discountOnUnits({ quantity: 4, currentQuantity: 3 }, 916.88, 3)).toBe(687.66);
    expect(discountOnUnits({ quantity: 2, currentQuantity: 2 }, 363.32, 2)).toBe(363.32);
    expect(discountOnUnits({ quantity: 2, currentQuantity: 0 }, 300, 0)).toBe(0);
    // Cancelled order mirrored at its ordered quantity keeps the whole discount.
    expect(discountOnUnits({ quantity: 2, currentQuantity: 0 }, 300, 2)).toBe(300);
    // Discount changed AFTER two units were removed: the removed ones keep the old one.
    const money = (amount: string) => ({ shopMoney: { amount } });
    const kids = { quantity: 4, originalUnitPriceSet: money('2499.0'), discountedUnitPriceAfterAllDiscountsSet: money('2092.05') };
    expect(discountOnUnits(kids, 1272.34, 2)).toBe(813.9);
  });
  it('liveLines drops removed lines (edited order)', () => {
    const lines = [
      { title: 'A', quantity: 2, current_quantity: 0 },
      { title: 'B', quantity: 1, current_quantity: 1 },
      { title: 'C', quantity: 1 },
    ];
    expect(liveLines(lines).map((l) => l.title)).toEqual(['B', 'C']);
  });
  it('keeps the ordered lines when every line is at 0 (cancelled / RTO)', () => {
    const lines = [
      { title: 'A', quantity: 2, current_quantity: 0 },
      { title: 'B', quantity: 1, currentQuantity: 0 },
    ];
    expect(mirrorLines(lines).map((x) => [x.line.title, x.qty])).toEqual([
      ['A', 2],
      ['B', 1],
    ]);
    expect(liveLines(lines).map((l) => l.title)).toEqual(['A', 'B']);
  });
  it('mirrorLines uses the current quantity for open orders', () => {
    const lines = [
      { title: 'A', quantity: 2, current_quantity: 0 },
      { title: 'B', quantity: 3, current_quantity: 1 },
    ];
    expect(mirrorLines(lines).map((x) => [x.line.title, x.qty])).toEqual([['B', 1]]);
  });
  it('currentOrOriginal keeps the original for cancelled orders only', () => {
    expect(currentOrOriginal(false, '3999', '4998')).toBe('3999');
    expect(currentOrOriginal(true, '0', '4998')).toBe('4998');
    expect(currentOrOriginal(false, null, '4998')).toBe('4998');
  });
});
