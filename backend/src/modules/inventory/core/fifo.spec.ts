import { ageBuckets, averageLeft, consume, costAt, giveBack, valuation } from './fifo';

const b = (id: number, day: string, cost: number, left: number) => ({ id, receivedAt: `2026-${day}T00:00:00Z`, unitCost: cost, qtyLeft: left });

describe('fifo.consume', () => {
  it('takes the oldest batch first, then the next', () => {
    const r = consume([b(2, '01-05', 220, 10), b(1, '12-01', 200, 10)].map((x, i) => (i === 1 ? { ...x, receivedAt: '2025-12-01T00:00:00Z' } : x)), 15, null);
    expect(r.takes).toEqual([
      { batchId: 1, qty: 10, unitCost: 200 },
      { batchId: 2, qty: 5, unitCost: 220 },
    ]);
    expect(r.cost).toBe(3100);
    expect(r.short).toBe(0);
  });

  it('costs short units at the newest batch cost', () => {
    const r = consume([b(1, '01-01', 100, 2), b(2, '02-01', 120, 0)], 5, 90);
    expect(r.takes).toEqual([{ batchId: 1, qty: 2, unitCost: 100 }]);
    expect(r.short).toBe(3);
    expect(r.shortUnitCost).toBe(120);
    expect(r.cost).toBe(200 + 360);
  });

  it('falls back to the item cost when there are no batches at all', () => {
    const r = consume([], 2, 515);
    expect(r.short).toBe(2);
    expect(r.cost).toBe(1030);
  });

  it('skips empty batches and breaks ties by id', () => {
    const r = consume([b(5, '01-01', 50, 3), b(4, '01-01', 40, 3), b(3, '01-01', 30, 0)], 4, null);
    expect(r.takes.map((x) => x.batchId)).toEqual([4, 5]);
  });
});

describe('fifo.giveBack', () => {
  it('returns units to the batches they left, last-taken first', () => {
    const moves = [
      { batchId: 1, qty: 10, unitCost: 200 },
      { batchId: 2, qty: 5, unitCost: 220 },
    ];
    expect(giveBack(moves, 7)).toEqual({ puts: [{ batchId: 2, qty: 5, unitCost: 220 }, { batchId: 1, qty: 2, unitCost: 200 }], rest: 0 });
    expect(giveBack(moves, 20).rest).toBe(5);
  });
});

describe('fifo.valuation', () => {
  it('values what is left at each batch cost', () => {
    expect(valuation([{ qtyLeft: 640, unitCost: 515 }, { qtyLeft: 500, unitCost: 540 }])).toBe(599600);
    expect(averageLeft([{ qtyLeft: 1, unitCost: 100 }, { qtyLeft: 3, unitCost: 200 }])).toBe(175);
    expect(averageLeft([])).toBeNull();
  });
});

describe('fifo.costAt', () => {
  const h = [
    { effectiveAt: '2026-01-05T00:00:00Z', oldCost: 200, newCost: 220 },
    { effectiveAt: '2026-03-01T00:00:00Z', oldCost: 220, newCost: 180 },
  ];
  it('uses the cost that applied on the day', () => {
    expect(costAt(h, '2026-01-04T23:00:00Z', 180)).toBe(200);
    expect(costAt(h, '2026-02-10T00:00:00Z', 180)).toBe(220);
    expect(costAt(h, '2026-03-02T00:00:00Z', 180)).toBe(180);
  });
  it('falls back to the current cost without history', () => {
    expect(costAt([], '2026-02-10T00:00:00Z', 515)).toBe(515);
  });
});

describe('fifo.ageBuckets', () => {
  it('buckets the stock left by age', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    const r = ageBuckets([b(1, '11-20', 1, 5), b(2, '10-01', 1, 3), b(3, '06-01', 1, 2)], now);
    expect(r).toEqual({ d0_30: 5, d31_90: 3, d90p: 2 });
  });
});
