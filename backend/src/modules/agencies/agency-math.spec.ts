import {
  validateApplication,
  agencySessionBlock,
  cleanPct,
  commissionAmount,
  earnsCommission,
  normalizeRefCode,
  slugify,
  totalsByCurrency,
} from './agency-math';

describe('agency-math', () => {
  it('commissionAmount rounds to 2 dp and ignores junk', () => {
    expect(commissionAmount(15000, 10)).toBe(1500);
    expect(commissionAmount(999.99, 12.5)).toBe(125);
    expect(commissionAmount(0, 10)).toBe(0);
    expect(commissionAmount(1000, 0)).toBe(0);
    expect(commissionAmount(1000, 150)).toBe(1000);
    expect(commissionAmount(NaN, 10)).toBe(0);
  });

  it('cleanPct clamps', () => {
    expect(cleanPct('12.345')).toBe(12.35);
    expect(cleanPct(-5)).toBe(0);
    expect(cleanPct(300)).toBe(100);
    expect(cleanPct('')).toBeNull();
    expect(cleanPct('abc')).toBeNull();
  });

  it('totalsByCurrency splits earned/paid and skips void', () => {
    const t = totalsByCurrency([
      { currency: 'PKR', amount: 100, status: 'earned' },
      { currency: 'pkr', amount: 50.5, status: 'paid' },
      { currency: 'PKR', amount: 999, status: 'void' },
      { currency: 'USD', amount: 3, status: 'earned' },
    ]);
    expect(t.PKR).toEqual({ earned: 100, paid: 50.5, total: 150.5 });
    expect(t.USD).toEqual({ earned: 3, paid: 0, total: 3 });
  });

  it('earnsCommission needs paid, > 0 and paid after link', () => {
    const linked = new Date('2026-12-01T00:00:00Z');
    const after = new Date('2026-12-05T00:00:00Z');
    const before = new Date('2026-11-20T00:00:00Z');
    expect(earnsCommission({ status: 'paid', amount: 100, paidAt: after, linkedAt: linked })).toBe(true);
    expect(earnsCommission({ status: 'paid', amount: 100, paidAt: before, linkedAt: linked })).toBe(false);
    expect(earnsCommission({ status: 'paid', amount: 0, paidAt: after, linkedAt: linked })).toBe(false);
    expect(earnsCommission({ status: 'pending', amount: 100, paidAt: after, linkedAt: linked })).toBe(false);
    expect(earnsCommission({ status: 'paid', amount: 100, paidAt: after, linkedAt: null })).toBe(false);
  });

  it('agencySessionBlock allows reads and operating, blocks billing/team/secrets', () => {
    expect(agencySessionBlock('GET', '/api/billing/invoices')).toBeNull();
    expect(agencySessionBlock('POST', '/api/inbox/conversations/5/send')).toBeNull();
    expect(agencySessionBlock('PATCH', '/api/shopify/orders/x')).toBeNull();
    expect(agencySessionBlock('POST', '/api/billing/plan-request')).not.toBeNull();
    expect(agencySessionBlock('PATCH', '/api/team/3/access')).not.toBeNull();
    expect(agencySessionBlock('POST', '/api/team')).not.toBeNull();
    expect(agencySessionBlock('POST', '/api/team-chat/threads/1/messages')).not.toBeNull();
    expect(agencySessionBlock('PATCH', '/api/settings/shopify/stores/2')).not.toBeNull();
    expect(agencySessionBlock('POST', '/api/auth/change-password')).not.toBeNull();
    expect(agencySessionBlock('POST', '/api/auth/logout')).toBeNull();
    expect(agencySessionBlock('PUT', '/api/settings/couriers/trax')).not.toBeNull();
    expect(agencySessionBlock('PUT', '/api/settings/couriers/city-mappings/bulk-default')).toBeNull();
    expect(agencySessionBlock('PATCH', '/api/settings/couriers/trax/booking')).toBeNull();
    expect(agencySessionBlock('POST', '/api/billing?x=1')).not.toBeNull();
    expect(agencySessionBlock('PATCH', '/api/settings/agency')).not.toBeNull();
  });

  it('normalizeRefCode + slugify', () => {
    expect(normalizeRefCode(' abc-123 ')).toBe('ABC123');
    expect(normalizeRefCode('ab')).toBeNull();
    expect(slugify('Pixel & Co. Agency')).toBe('pixel-co-agency');
    expect(slugify('***')).toBe('agency');
  });

  it('validateApplication cleans and reports every problem', () => {
    const ok = validateApplication({
      agencyName: ' Pixel Co ', name: 'Ali', email: 'ALI@Pixel.PK', phone: '0300 1234567',
      password: 'secret123', website: 'pixel.pk', expectedClients: '6-20', city: 'Lahore',
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.email).toBe('ali@pixel.pk');
      expect(ok.value.website).toBe('https://pixel.pk');
      expect(ok.value.agencyName).toBe('Pixel Co');
    }
    const bad = validateApplication({ agencyName: '', name: '', email: 'x', phone: '1', password: 'short', expectedClients: 'lots' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.problems.length).toBe(5);
    const ec = validateApplication({ agencyName: 'AB', name: 'Al', email: 'a@b.co', phone: '1234567', password: '12345678', expectedClients: 'lots' });
    expect(ec.ok && ec.value.expectedClients).toBe(null);
  });
});
