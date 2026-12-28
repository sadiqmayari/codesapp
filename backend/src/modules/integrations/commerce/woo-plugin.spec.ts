import { freshTs, normalizeSite, returnUrl, sameSite, sha256, verifierMatches } from './woo-plugin.util';

describe('woo plugin handshake', () => {
  it('normalises https sites and refuses the rest', () => {
    expect(normalizeSite('https://Shop.pk/')).toBe('https://shop.pk');
    expect(normalizeSite('https://shop.pk/store/')).toBe('https://shop.pk/store');
    for (const bad of ['http://shop.pk', 'https://localhost', 'https://10.0.0.1', 'https://a:b@shop.pk', 'https://db.internal', '', null])
      expect(normalizeSite(bad)).toBeNull();
  });
  it('matches the same store', () => {
    expect(sameSite('http://www.shop.pk/', 'https://shop.pk')).toBe(true);
    expect(sameSite('https://shop.pk/a', 'https://shop.pk/b')).toBe(false);
    expect(sameSite(null, '')).toBe(false);
  });
  it('only returns to the wp-admin of that site', () => {
    const ok = 'https://shop.pk/wp-admin/admin.php?page=codesapp';
    expect(returnUrl('https://shop.pk', ok, { ca_code: 'x' })).toBe(`${ok}&ca_code=x`);
    for (const bad of [
      'https://evil.com/wp-admin/admin.php?page=codesapp',
      'http://shop.pk/wp-admin/admin.php?page=codesapp',
      'https://shop.pk/other?page=codesapp',
      'https://shop.pk/wp-admin/admin.php?page=other',
      'javascript:alert(1)',
    ])
      expect(returnUrl('https://shop.pk', bad, {})).toBeNull();
  });
  it('checks the verifier and the clock', () => {
    expect(verifierMatches('abc', sha256('abc'))).toBe(true);
    expect(verifierMatches('abd', sha256('abc'))).toBe(false);
    expect(freshTs(1000, 1_000_000 + 599_000)).toBe(true);
    expect(freshTs(1000, 1_000_000 + 700_000)).toBe(false);
    expect(freshTs('x')).toBe(false);
  });
});
