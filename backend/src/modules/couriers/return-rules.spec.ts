import { notReturnReason, RECEIVABLE_STATUSES } from './return-rules';

describe('notReturnReason', () => {
  it('refuses a delivered parcel whose COD was paid (#48420 case)', () => {
    const r = notReturnReason({
      status: 'delivered',
      delivered_at: new Date('2026-10-24T20:20:00Z'),
      courier_settled_at: new Date('2026-10-27T17:17:00Z'),
    });
    expect(r).toContain('Delivered on 2026-10-24');
    expect(r).toContain('COD was paid');
  });
  it('refuses a booking cancelled before pickup', () => {
    expect(notReturnReason({ status: 'cancelled' })).toMatch(/cancelled before pickup/);
  });
  it('accepts every in-flight status', () => {
    for (const s of RECEIVABLE_STATUSES) expect(notReturnReason({ status: s })).toBeNull();
  });
  it('treats an already-received parcel as a no-op re-scan', () => {
    expect(notReturnReason({ status: 'cancelled', received_at: new Date() })).toBeNull();
  });
});
