import {
  extractSignals,
  extractWhatsapp,
  followupDue,
  hostOf,
  isExcludedHost,
  scoreLead,
  unsubToken,
  verifyUnsubToken,
} from './sales-math';

const SHOP_HTML = `<html><head><title>Noor Threads | Lawn</title>
<script src="https://cdn.shopify.com/s/x.js"></script>
<script>Shopify.shop = "noor-threads.myshopify.com";</script></head>
<body>Cash on Delivery all over Pakistan. Shipped via PostEx &amp; Leopards.
<a href="https://wa.me/923001234567?text=hi">WhatsApp</a>
<a href="https://instagram.com/noorthreads">IG</a> hello@noorthreads.pk logo@2x.png</body></html>`;

describe('sales-math', () => {
  it('hostOf + exclusions', () => {
    expect(hostOf('https://www.Khayest.pk/collections/x')).toBe('khayest.pk');
    expect(hostOf('noorthreads.pk')).toBe('noorthreads.pk');
    expect(hostOf('nope')).toBeNull();
    expect(isExcludedHost('daraz.pk')).toBe(true);
    expect(isExcludedHost('shop.myshopify.com')).toBe(true);
    expect(isExcludedHost('khayest.pk')).toBe(false);
  });

  it('extracts signals from a Shopify page', () => {
    const s = extractSignals(SHOP_HTML, 'https://noorthreads.pk');
    expect(s.platform).toBe('shopify');
    expect(s.shopifyHandle).toBe('noor-threads.myshopify.com');
    expect(s.emails).toEqual(['hello@noorthreads.pk']);
    expect(s.whatsapp).toEqual(['923001234567']);
    expect(s.instagram).toBe('noorthreads');
    expect(s.couriers).toEqual(expect.arrayContaining(['PostEx', 'Leopards']));
    expect(s.cod).toBe(true);
    expect(s.pakistan).toBe(true);
  });

  it('normalises local WhatsApp numbers', () => {
    expect(extractWhatsapp('https://wa.me/03001234567')).toEqual(['923001234567']);
    expect(extractWhatsapp('api.whatsapp.com/send?phone=+92 300 1234567')).toEqual(['923001234567']);
  });

  it('scores', () => {
    const s = extractSignals(SHOP_HTML, 'https://noorthreads.pk');
    expect(scoreLead({ ...s, productCount: 300 }).score).toBe(5);
    expect(scoreLead({ ...s, productCount: 5 }).score).toBe(3);
    expect(scoreLead({ ...s, pakistan: false, productCount: 300 }).score).toBe(0);
    expect(scoreLead({ ...s, emails: [], whatsapp: [], productCount: 300 }).score).toBe(0);
    expect(scoreLead({ ...s, platform: 'other', productCount: 300 }).score).toBe(0);
  });

  it('follow-up timing', () => {
    const sent = new Date('2026-11-01T10:00:00Z');
    expect(followupDue(1, sent, [3, 7], new Date('2026-11-03T10:00:00Z'))).toBe(false);
    expect(followupDue(1, sent, [3, 7], new Date('2026-11-04T10:00:00Z'))).toBe(true);
    expect(followupDue(3, sent, [3, 7], new Date('2026-12-30T10:00:00Z'))).toBe(false);
  });

  it('unsubscribe token round-trips and rejects tampering', () => {
    const t = unsubToken('s3cret', 'Hello@Shop.pk');
    expect(verifyUnsubToken('s3cret', t)).toBe('hello@shop.pk');
    expect(verifyUnsubToken('other', t)).toBeNull();
    expect(verifyUnsubToken('s3cret', `${t}x`)).toBeNull();
    expect(verifyUnsubToken('s3cret', 'garbage')).toBeNull();
  });
});
