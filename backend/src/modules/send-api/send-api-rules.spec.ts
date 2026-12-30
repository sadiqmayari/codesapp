import {
  checkNumber,
  codeComponents,
  freshTimestamp,
  isSixDigits,
  keyCountries,
  maskPhone,
  matchKey,
  nextSendStatus,
  readVariables,
  redact,
  sign,
} from './send-api-rules';

const raw = Buffer.from('{"to":"923001234567"}');

describe('send-api rules', () => {
  it('finds the key by its signature, whatever the order', () => {
    const keys = [{ id: 1, secret: 'a'.repeat(32) }, { id: 2, secret: 'b'.repeat(32) }];
    const sig = sign(keys[1].secret, '100', raw).toString('hex');
    expect(matchKey(keys, '100', raw, sig)?.id).toBe(2);
    expect(matchKey(keys, '101', raw, sig)).toBeNull();
    expect(matchKey(keys, '100', Buffer.from('{}'), sig)).toBeNull();
    for (const bad of [undefined, '', 'zz', sig.slice(2), sig + '00']) expect(matchKey(keys, '100', raw, bad)).toBeNull();
  });
  it('accepts 5 minutes either way', () => {
    const now = 1_800_000_000_000;
    const at = (d: number) => freshTimestamp(String(now / 1000 + d), now);
    expect([at(0), at(-300), at(300)]).toEqual([true, true, true]);
    expect([at(-301), at(301)]).toEqual([false, false]);
    for (const bad of [undefined, '', 'abc', '1e9', '-5']) expect(freshTimestamp(bad, now)).toBe(false);
  });
  it('checks the number and country', () => {
    expect(checkNumber('923001234567', ['PK'])).toEqual({ ok: true, phone: '923001234567' });
    for (const bad of ['03001234567', '+923001234567', '92300123456', '922134567890', '9230012345678', 923001234567, null]) {
      expect(checkNumber(bad, ['PK']).ok).toBe(false);
    }
    expect(checkNumber('971501234567', ['PK']).ok).toBe(false);
    expect(checkNumber('971501234567', ['PK', 'AE']).ok).toBe(true);
    expect(keyCountries(null, 'PK')).toEqual(['PK']);
    expect(keyCountries(['ae'], 'PK')).toEqual(['AE']);
  });
  it('takes exactly six digits', () => {
    expect(isSixDigits('012345')).toBe(true);
    for (const bad of ['12345', '1234567', '12345a', 123456, '١٢٣٤٥٦']) expect(isSixDigits(bad)).toBe(false);
  });
  it('puts the code in the text and in the button', () => {
    expect(codeComponents('123456')).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: '123456' }] },
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: '123456' }] },
    ]);
  });
  it('reads variables as a list or numbered', () => {
    expect(readVariables(['Ali', 5])).toEqual({ '1': 'Ali', '2': '5' });
    expect(readVariables({ '1': 'Ali' })).toEqual({ '1': 'Ali' });
    for (const bad of ['x', [{}], { name: 'x' }, ['x'.repeat(1025)]]) expect(readVariables(bad)).toBeNull();
  });
  it('masks and redacts', () => {
    expect(maskPhone('923001234567')).toBe('9230****567');
    expect(redact('bad 123456 and 123456', '123456')).toBe('bad ****** and ******');
  });
  it('only moves a status forward', () => {
    expect(nextSendStatus('accepted', 'sent')).toBe('sent');
    expect(nextSendStatus('sent', 'read')).toBe('read');
    expect(nextSendStatus('read', 'delivered')).toBeNull();
    expect(nextSendStatus('sent', 'sent')).toBeNull();
    expect(nextSendStatus('sent', 'failed')).toBe('failed');
    expect(nextSendStatus('failed', 'delivered')).toBeNull();
    expect(nextSendStatus('sent', 'weird')).toBeNull();
  });
});
