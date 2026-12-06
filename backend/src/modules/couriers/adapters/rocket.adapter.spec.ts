import { RocketAdapter, parseRocketTime } from './rocket.adapter';

describe('Rocket mapStatus', () => {
  const a = new RocketAdapter();
  const m = (s: string) => a.mapStatus(s);

  it('never reads a failed delivery as delivered (#59901)', () => {
    expect(m('Delivery Failed')).toBe('attempted');
    expect(m('Delivery Unsuccessful')).toBe('attempted');
    expect(m('Not Delivered')).toBe('attempted');
  });

  it('return legs are returns, not deliveries to the customer', () => {
    expect(m('Return Out For Delivery')).toBe('failed');
    expect(m('Return Initiated')).toBe('failed');
    expect(m('Returned to Shipper')).toBe('returned');
  });

  it('real deliveries still map', () => {
    expect(m('Delivered')).toBe('delivered');
    expect(m('Delivery Successful')).toBe('delivered');
    expect(m('Delivered to Consignee')).toBe('delivered');
    expect(m('Out for Delivery')).toBe('out_for_delivery');
  });

  it('unknown "delivery …" wording throws instead of guessing delivered', () => {
    expect(() => m('Delivery Rescheduled')).toThrow();
    expect(() => m('Ready for Delivery')).toThrow();
  });
});

describe('parseRocketTime', () => {
  it('reads Rocket times as Pakistan time', () => {
    expect(parseRocketTime('30-Nov-2026 - 04:32 pm').toISOString()).toBe('2026-11-30T11:32:00.000Z');
    expect(parseRocketTime('2026-11-30 11:30:09').toISOString()).toBe('2026-11-30T06:30:09.000Z');
    expect(parseRocketTime('2026-11-30T11:30:09Z').toISOString()).toBe('2026-11-30T11:30:09.000Z');
  });
});
