import { canMoveStatus } from './status-rank';

describe('canMoveStatus', () => {
  it('lets a parcel move forward', () => {
    expect(canMoveStatus('booked', 'in_transit')).toBe(true);
    expect(canMoveStatus('in_transit', 'delivered')).toBe(true);
    expect(canMoveStatus('attempted', 'failed')).toBe(true);
  });

  it('allows a re-attempt but never a drop back to pre-pickup', () => {
    expect(canMoveStatus('attempted', 'out_for_delivery')).toBe(true);
    expect(canMoveStatus('failed', 'in_transit')).toBe(true);
    expect(canMoveStatus('in_transit', 'booked')).toBe(false);
    expect(canMoveStatus('attempted', 'ready_for_pickup')).toBe(false);
  });

  it('locks a received parcel', () => {
    expect(canMoveStatus('failed', 'delivered', { receivedAt: new Date() })).toBe(false);
    expect(canMoveStatus('failed', 'returned', { receivedAt: '2026-12-01' })).toBe(false);
  });

  it('delivered only becomes a return, and never after the COD was paid', () => {
    expect(canMoveStatus('delivered', 'returned')).toBe(true);
    expect(canMoveStatus('delivered', 'returned', { settledAt: new Date() })).toBe(false);
    expect(canMoveStatus('delivered', 'in_transit')).toBe(false);
    expect(canMoveStatus('delivered', 'failed')).toBe(false);
  });

  it('returned is final; cancelled only becomes returned', () => {
    expect(canMoveStatus('returned', 'delivered')).toBe(false);
    expect(canMoveStatus('cancelled', 'in_transit')).toBe(false);
    expect(canMoveStatus('cancelled', 'returned')).toBe(true);
  });
});
