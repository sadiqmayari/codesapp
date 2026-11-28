import { mapMetaSendError } from './meta-send-error';

describe('mapMetaSendError', () => {
  it('maps the re-engagement error to a closed window', () => {
    const m = mapMetaSendError(131047, 'Re-engagement message');
    expect(m).toMatchObject({ kind: 'window_closed', status: 403, code: 'WINDOW_CLOSED' });
  });
  it('maps undeliverable', () => {
    expect(mapMetaSendError(131026, 'x').kind).toBe('undeliverable');
  });
  it('maps rate limits to 429', () => {
    expect(mapMetaSendError(130429, 'x').status).toBe(429);
    expect(mapMetaSendError(131056, 'x').kind).toBe('rate_limited');
  });
  it('maps template parameter errors', () => {
    const m = mapMetaSendError(132012, 'Parameter format does not match');
    expect(m.kind).toBe('template');
    expect(m.message).toContain('Parameter format');
  });
  it('maps an expired token', () => {
    expect(mapMetaSendError(190, 'x').code).toBe('TOKEN_INVALID');
  });
  it('keeps Meta text for unknown codes', () => {
    const m = mapMetaSendError(999999, 'Something odd');
    expect(m).toMatchObject({ kind: 'unknown', status: 502, message: 'Something odd' });
  });
});
