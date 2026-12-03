import {
  clockParts,
  TRUNK_SYNC_HOURS,
  companyOfAgentEndpoint,
  inboundAuthList,
  outboundAnswer,
  sameNumber,
  trunkIds,
} from './sip-trunk';

describe('sip-trunk', () => {
  it('builds ids from the phone number id', () => {
    expect(trunkIds('1470177626180398')).toEqual({
      authIn: 'wa-in-1470177626180398',
      authOut: 'wa-out-1470177626180398',
      endpoint: 'wa-1470177626180398',
    });
  });

  it('lists the legacy auth first, then per-number auths, deduped', () => {
    expect(inboundAuthList(['wa-in-9', 'wa-in-1', 'wa-in-9', 'agent-3-4', 'meta-auth'])).toBe(
      'meta-auth,wa-in-1,wa-in-9',
    );
    expect(inboundAuthList([])).toBe('meta-auth');
  });

  it('reads the company from an agent endpoint', () => {
    expect(companyOfAgentEndpoint('agent-9-52')).toBe(9);
    expect(companyOfAgentEndpoint('agent1')).toBeNull();
    expect(companyOfAgentEndpoint('agent-web')).toBeNull();
    expect(companyOfAgentEndpoint('')).toBeNull();
  });

  it('picks the primary wired number for outbound', () => {
    expect(
      outboundAnswer([
        { endpoint: 'wa-1', callerid: '+92300 1' },
        { endpoint: 'wa-2', callerid: '923002', isPrimary: true },
      ]),
    ).toBe('wa-2|+923002');
    expect(outboundAnswer([{ endpoint: 'wa-1', callerid: '+923001' }])).toBe('wa-1|+923001');
    expect(outboundAnswer([])).toBe('');
  });

  it('compares numbers by their last 10 digits', () => {
    expect(sameNumber('+923127381628', '923127381628')).toBe(true);
    expect(sameNumber('03127381628', '+923127381628')).toBe(true);
    expect(sameNumber('+923127381628', '+923127381629')).toBe(false);
    expect(sameNumber('', '123')).toBe(false);
  });

  it('reads the tenant-local day and hour', () => {
    // 2026-12-03 19:30 UTC = 2026-12-04 00:30 in Karachi (UTC+5).
    const d = new Date('2026-12-03T19:30:00Z');
    expect(clockParts(d, 'Asia/Karachi')).toEqual({ day: '2026-12-04', hour: 0 });
    expect(clockParts(d, 'Asia/Dubai')).toEqual({ day: '2026-12-03', hour: 23 });
  });

  it('falls back to Karachi for an empty or bad timezone', () => {
    const d = new Date('2026-12-03T10:00:00Z');
    expect(clockParts(d, null).hour).toBe(15);
    expect(clockParts(d, 'Not/AZone').hour).toBe(15);
  });

  it('re-syncs at midnight and 3 pm', () => {
    expect(TRUNK_SYNC_HOURS).toEqual([0, 15]);
  });
});
