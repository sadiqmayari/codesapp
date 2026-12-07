import * as crypto from 'crypto';
import {
  dexErrorText,
  dexExternalOrderId,
  dexOk,
  dexPhone,
  iopSign,
  mapDexStatus,
} from './dex.adapter';
import { normalizeEvent } from '../shipment-tracking.service';

describe('DEX adapter (pure)', () => {
  it('signs like the Daraz IOP SDK (path + sorted key/values, HMAC-SHA256, upper hex)', () => {
    const params = { timestamp: '1', app_key: '506678', sign_method: 'sha256', b: 'x' };
    const expected = crypto
      .createHmac('sha256', 'sec')
      .update('/logistics/epis/packages' + 'app_key506678' + 'bx' + 'sign_methodsha256' + 'timestamp1')
      .digest('hex')
      .toUpperCase();
    expect(iopSign('/logistics/epis/packages', params, 'sec')).toBe(expected);
    expect(iopSign('/x', { ...params, sign: 'ignored' }, 'sec')).toBe(iopSign('/x', params, 'sec'));
  });

  it('formats Pakistani phones with the 92 prefix', () => {
    expect(dexPhone('0300-1234567')).toBe('923001234567');
    expect(dexPhone('+92 300 1234567')).toBe('923001234567');
    expect(dexPhone('3001234567')).toBe('923001234567');
    expect(dexPhone('00923001234567')).toBe('923001234567');
  });

  it('builds the external order id from the order name', () => {
    expect(dexExternalOrderId('#1042')).toBe('#1042');
    expect(dexExternalOrderId('BRF-1042')).toBe('BRF-1042');
    expect(dexExternalOrderId('#1042', 2)).toBe('#1042-2');
  });

  it('reads EPIS success + errors', () => {
    expect(dexOk({ success: true })).toBe(true);
    expect(dexOk({ success: 'false', code: '0' })).toBe(false);
    expect(dexOk({ code: '0', data: {} })).toBe(true);
    expect(dexOk({ code: 'IncompleteSignature', message: 'bad' })).toBe(false);
    expect(
      dexErrorText({ errorMessage: 'Bad request', errors: [{ field: '$.items.name', errorMessage: 'name must not be blank' }] }),
    ).toBe('Bad request; items.name: name must not be blank');
  });

  it.each([
    ['domestic_out_for_delivery', 'out_for_delivery'],
    ['domestic_delivered', 'delivered'],
    ['domestic_1st_attempt_failed', 'attempted'],
    ['delivery_failed', 'attempted'],
    ['domestic_sorting_center_transit', 'in_transit'],
    ['domestic_first_mile_handed_over', 'picked_up'],
    ['ready_to_ship', 'ready_for_pickup'],
    ['package_created', 'booked'],
    ['domestic_return_in_transit', 'failed'],
    ['returned_to_seller', 'returned'],
    ['domestic_returned_to_seller', 'returned'],
    ['package_cancelled', 'cancelled'],
    ['lost', 'failed'],
  ])('maps %s → %s', (raw, want) => {
    expect(mapDexStatus(raw)).toBe(want);
  });

  it('throws on an unknown status', () => {
    expect(() => mapDexStatus('zzz_unknown')).toThrow(/Unmapped dex status/);
    expect(() => mapDexStatus('')).toThrow();
  });

  it('normalizes the DEX push sample', () => {
    const ev = normalizeEvent('dex' as any, {
      packageCode: 'FU5000010000000000009212345678',
      eposSellerId: '4000000000000',
      location: 'hub city',
      externalOrderId: 'your order ID',
      trackingNumber: 'PK-DEX123456789',
      processTime: '1792415334675',
      properties: '{"originalTrackingNumber":"PK-DEX123456789","isExtOrder":true}',
      status: 'domestic_out_for_delivery',
    });
    expect(ev).toEqual({ trackingNumber: 'PK-DEX123456789', rawStatus: 'domestic_out_for_delivery', reason: 'hub city' });
  });
});
