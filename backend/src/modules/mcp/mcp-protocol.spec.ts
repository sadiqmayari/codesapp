import {
  bearerFrom, checkRange, hashToken, isNotification, LATEST_VERSION, listShape, makeToken, negotiateVersion, parseMessage, RPC, sameHash,
  toolResult, toolsForScope, WindowLimiter,
} from './mcp-protocol';

describe('mcp protocol', () => {
  it('makes tokens that only store a hash', () => {
    const t = makeToken();
    expect(t.token.startsWith('ca_mcp_')).toBe(true);
    expect(t.hash).toBe(hashToken(t.token));
    expect(t.hash).toHaveLength(64);
    expect(t.hint).toBe(t.token.slice(-4));
    expect(makeToken().token).not.toBe(t.token);
    expect(sameHash(t.hash, hashToken(t.token))).toBe(true);
    expect(sameHash(t.hash, 'x')).toBe(false);
  });

  it('reads only our bearer tokens', () => {
    expect(bearerFrom('Bearer ca_mcp_abc')).toBe('ca_mcp_abc');
    expect(bearerFrom('bearer  ca_mcp_abc ')).toBe('ca_mcp_abc');
    expect(bearerFrom('Bearer eyJhbGciOi')).toBeNull();
    expect(bearerFrom(undefined)).toBeNull();
    expect(bearerFrom(`Bearer ca_mcp_${'x'.repeat(200)}`)).toBeNull();
  });

  it('negotiates the protocol version', () => {
    expect(negotiateVersion('2025-03-26')).toBe('2025-03-26');
    expect(negotiateVersion('1999-01-01')).toBe(LATEST_VERSION);
    expect(negotiateVersion(undefined)).toBe(LATEST_VERSION);
  });

  it('validates JSON-RPC messages', () => {
    const ok = parseMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect('req' in ok).toBe(true);
    const bad = parseMessage({ id: 2, method: 'x' });
    expect('error' in bad && bad.error.error.code).toBe(RPC.INVALID_REQUEST);
    expect('error' in bad && bad.error.id).toBe(2);
    const badParams = parseMessage({ jsonrpc: '2.0', id: 3, method: 'x', params: [1] });
    expect('error' in badParams && badParams.error.error.code).toBe(RPC.INVALID_PARAMS);
    const note = parseMessage({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect('req' in note && isNotification(note.req)).toBe(true);
  });

  it('hides publish tools from read tokens and marks hints', () => {
    const all = [
      { name: 'explore', title: 'Explore', description: '', inputSchema: {}, readOnly: true },
      { name: 'publish_ad_change', title: 'Publish', description: '', inputSchema: {}, publish: true },
    ];
    expect(toolsForScope(all, 'read').map((t) => t.name)).toEqual(['explore']);
    expect(toolsForScope(all, 'publish')).toHaveLength(2);
    const shape = listShape(all);
    expect(shape.tools[0].annotations.readOnlyHint).toBe(true);
    expect(shape.tools[1].annotations.destructiveHint).toBe(true);
  });

  it('shapes tool results', () => {
    expect(toolResult({ a: 1 })).toEqual({ content: [{ type: 'text', text: '{"a":1}' }], structuredContent: { a: 1 } });
    expect(toolResult({ error: 'no' }, true).isError).toBe(true);
    expect(toolResult([1, 2]).structuredContent).toBeUndefined();
  });

  it('checks ranges and limits', () => {
    expect(checkRange('2026-12-01', '2026-12-18')).toEqual({ from: '2026-12-01', to: '2026-12-18' });
    expect(() => checkRange('2026-12-18', '2026-12-01')).toThrow(/before/);
    expect(() => checkRange('yesterday', '2026-12-01')).toThrow(/YYYY-MM-DD/);
    const l = new WindowLimiter(2, 1000);
    expect([l.allow('a', 0), l.allow('a', 1), l.allow('a', 2), l.allow('a', 1001)]).toEqual([true, true, false, true]);
  });
});
