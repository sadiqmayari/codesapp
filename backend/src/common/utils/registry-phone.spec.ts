import {
  countryIsoOf,
  erasedPhone,
  foldOrderRows,
  orderPhoneVariants,
  registryKey,
  repairLegacyKey,
} from './registry-phone';

describe('registry-phone', () => {
  it('resolves the tenant country', () => {
    expect(countryIsoOf('PK')).toBe('PK');
    expect(countryIsoOf('92')).toBe('PK');
    expect(countryIsoOf('+971')).toBe('AE');
    expect(countryIsoOf('ae')).toBe('AE');
    expect(countryIsoOf(null)).toBe('PK');
    expect(countryIsoOf('zz')).toBe('PK');
  });

  it('keys every format of one person the same', () => {
    for (const raw of ['923001234567', '+923001234567', '03001234567', '0300-1234567', '00923001234567', '3001234567']) {
      expect(registryKey(raw, 'PK')).toBe('923001234567');
    }
  });

  it('never adds +92 to a foreign number', () => {
    expect(registryKey('971501234567', 'PK')).toBe('971501234567');
    expect(registryKey('+971 50 123 4567', 'PK')).toBe('971501234567');
    expect(registryKey('0501234567', 'AE')).toBe('971501234567');
  });

  it('rejects junk', () => {
    expect(registryKey('', 'PK')).toBe('');
    expect(registryKey('12', 'PK')).toBe('');
    expect(registryKey('abc', 'PK')).toBe('');
  });

  it('repairs keys written by the old +92 default', () => {
    expect(repairLegacyKey('+92971501234567')).toBe('971501234567');
    expect(repairLegacyKey('+923001234567')).toBe('923001234567');
    expect(repairLegacyKey('+92213456789')).toBe('92213456789');
    expect(repairLegacyKey('')).toBe('');
  });

  it('lists the order spellings', () => {
    const v = orderPhoneVariants('923001234567', 'PK', '+92 300 1234567');
    expect(v).toEqual(expect.arrayContaining(['923001234567', '+923001234567', '03001234567', '3001234567', '+92 300 1234567']));
  });

  it('erased phone is stable and hides the number', () => {
    expect(erasedPhone('923001234567')).toBe(erasedPhone('923001234567'));
    expect(erasedPhone('923001234567')).not.toContain('300');
    expect(erasedPhone('923001234567').length).toBeLessThanOrEqual(32);
  });

  it('folds raw phone rows onto one person', () => {
    const m = foldOrderRows(
      [
        { phone: '+923001234567', orders: 2, kept_orders: 1, cancelled_orders: 0, returned_orders: 1, gross: 1000, net: 450, first_at: '2026-01-05', last_at: '2026-03-01', latest: '20260301000000|#1002|PKR' },
        { phone: '03001234567', orders: 1, kept_orders: 1, cancelled_orders: 0, returned_orders: 0, gross: 600, net: 600, first_at: '2025-12-01', last_at: '2026-04-01', latest: '20260401000000|#1010|PKR' },
        { phone: '', orders: 5, kept_orders: 5, cancelled_orders: 0, returned_orders: 0, gross: 1, net: 1, first_at: null, last_at: null, latest: null },
      ],
      'PK',
    );
    expect(m.size).toBe(1);
    const p = m.get('923001234567')!;
    expect(p.orders).toBe(3);
    expect(p.kept).toBe(2);
    expect(p.returned).toBe(1);
    expect(p.net).toBe(1050);
    expect(p.gross).toBe(1600);
    expect(p.firstAt?.toISOString().slice(0, 10)).toBe('2025-12-01');
    expect(p.lastName).toBe('#1010');
    expect(p.currency).toBe('PKR');
  });
});
