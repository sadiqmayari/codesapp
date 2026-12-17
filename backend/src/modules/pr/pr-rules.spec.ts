import {
  campaignCountries,
  checkLocation,
  checkPhone,
  closedReason,
  instagramHandle,
  isoOfCanonPhone,
  mergeFlags,
  newVerifyCode,
  parseVerifyCode,
} from './pr-rules';

describe('pr-rules', () => {
  it('makes and reads verify codes', () => {
    const c = newVerifyCode();
    expect(c).toMatch(/^PR-[A-HJ-NP-Z2-9]{5}$/);
    expect(parseVerifyCode(`PR code ${c} for Eid`)).toBe(c);
    expect(parseVerifyCode('pr-7k3q9')).toBe('PR-7K3Q9');
    expect(parseVerifyCode('PR7K3Q9')).toBe('PR-7K3Q9');
    expect(parseVerifyCode('hello')).toBeNull();
    expect(parseVerifyCode('PR-7K3Q0')).toBeNull(); // 0 not in alphabet
  });

  it('finds the phone country', () => {
    expect(isoOfCanonPhone('923001234567')).toBe('PK');
    expect(isoOfCanonPhone('971501234567')).toBe('AE');
    expect(isoOfCanonPhone('14155550123')).toBe('US');
    expect(isoOfCanonPhone('9999')).toBeNull();
  });

  it('checks the phone against the campaign countries', () => {
    expect(checkPhone('0300 1234567', 'PK', ['PK'])).toEqual({ ok: true, canon: '923001234567', country: 'PK' });
    const uae = checkPhone('+971 50 123 4567', 'PK', ['PK']);
    expect(uae.ok).toBe(false);
    expect(uae.ok === false && uae.reason).toBe('country');
    expect(checkPhone('+971 50 123 4567', 'PK', ['PK', 'AE']).ok).toBe(true);
    expect(checkPhone('12', 'PK', ['PK']).ok).toBe(false);
    expect(checkPhone('+1 416 555 0123', 'PK', ['CA']).ok).toBe(true); // +1 shared
  });

  it('defaults countries to the tenant', () => {
    expect(campaignCountries(null, 'PK')).toEqual(['PK']);
    expect(campaignCountries(['ae', 'pk', 'bad', 3], 'PK')).toEqual(['AE', 'PK']);
  });

  it('flags or blocks by location', () => {
    expect(checkLocation('PK', ['PK'], true)).toEqual({ flag: null, block: false });
    expect(checkLocation('IN', ['PK'], false)).toEqual({ flag: 'location_outside', block: false });
    expect(checkLocation('IN', ['PK'], true)).toEqual({ flag: 'location_outside', block: true });
    expect(checkLocation(null, ['PK'], true)).toEqual({ flag: null, block: false });
    expect(checkLocation('XX', ['PK'], true).block).toBe(false);
    expect(checkLocation('T1', ['PK'], true).block).toBe(true);
  });

  it('reads instagram handles', () => {
    expect(instagramHandle('https://www.instagram.com/Sara.Styles/?hl=en')).toBe('sara.styles');
    expect(instagramHandle('@sara_k')).toBe('sara_k');
    expect(instagramHandle('https://instagram.com/reel/abc')).toBe('');
    expect(instagramHandle('not a handle!')).toBe('');
  });

  it('merges flags and closes campaigns', () => {
    expect(mergeFlags(['low_followers'], [null, 'low_followers', 'phone_changed'])).toEqual(['low_followers', 'phone_changed']);
    const now = new Date('2026-12-17T10:00:00Z');
    expect(closedReason({ closes_at: new Date('2026-12-16T00:00:00Z'), max_submissions: null }, 0, now)).toMatch(/closed/);
    expect(closedReason({ closes_at: null, max_submissions: 10 }, 10, now)).toMatch(/all the applications/);
    expect(closedReason({ closes_at: null, max_submissions: 10 }, 9, now)).toBeNull();
  });
});
