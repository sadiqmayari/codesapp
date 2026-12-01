import { dayBounds, monthDays, shipBasisSales, tzOffsetOf } from './sales-by-ship';

describe('sales-by-ship dates', () => {
  it('Karachi offset', () => {
    expect(tzOffsetOf('Asia/Karachi')).toEqual({ str: '+05:00', min: 300 });
    expect(tzOffsetOf(null)).toEqual({ str: '+05:00', min: 300 });
  });
  it('tenant-local month → UTC window (PKT starts 19:00 the day before)', () => {
    const { from, to } = monthDays('2026-11');
    expect([from, to]).toEqual(['2026-11-01', '2026-11-30']);
    const b = dayBounds(from, to, 300);
    expect(b.from.toISOString()).toBe('2026-10-31T19:00:00.000Z');
    expect(b.to.toISOString()).toBe('2026-11-30T19:00:00.000Z');
  });
  it('February in a leap year', () => {
    expect(monthDays('2028-02').to).toBe('2028-02-29');
  });
});

describe('shipBasisSales', () => {
  it('net = shipped − returns received; RTO = parcels ÷ shipped', async () => {
    const db = {
      $queryRawUnsafe: jest.fn()
        .mockResolvedValueOnce([{ c: 8324, net: 30351219, d: 2592554 }])
        .mockResolvedValueOnce([{ c: 1242, v: 4526704 }]),
    };
    const r = await shipBasisSales(db as never, 3, new Date(0), new Date(1));
    expect(r.net).toBe(25824515);
    expect(r.gross).toBe(32943773);
    expect(r.rtoRate).toBe(14.9);
  });
});
