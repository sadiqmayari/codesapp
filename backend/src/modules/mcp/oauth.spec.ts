import {
  authServerMetadata, checkAuthorize, normalizeRegistration, OAuthError, pkceChallenge, protectedResourceMetadata, requestedScope, resourceOk,
  validRedirect, verifyPkce, withParams,
} from './oauth';
import { bearerFrom } from './mcp-protocol';

const MCP = 'https://apps.codentra.pk/api/mcp';
const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';

describe('mcp oauth', () => {
  it('checks PKCE S256 (RFC 7636 example)', () => {
    expect(pkceChallenge(verifier)).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    expect(verifyPkce(verifier, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')).toBe(true);
    expect(verifyPkce('short', pkceChallenge('short'))).toBe(false);
    expect(verifyPkce(undefined, 'x')).toBe(false);
  });

  it('accepts https redirects and localhost only', () => {
    expect(validRedirect('https://claude.ai/api/mcp/auth_callback')).toBe(true);
    expect(validRedirect('http://localhost:6274/oauth/callback')).toBe(true);
    expect(validRedirect('http://127.0.0.1:33418/callback')).toBe(true);
    expect(validRedirect('http://evil.com/cb')).toBe(false);
    expect(validRedirect('https://claude.ai/cb#frag')).toBe(false);
    expect(validRedirect('javascript:alert(1)')).toBe(false);
  });

  it('normalises a registration', () => {
    const r = normalizeRegistration({ client_name: 'Claude', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'], grant_types: ['authorization_code', 'refresh_token'], token_endpoint_auth_method: 'none' });
    expect(r).toEqual({ name: 'Claude', redirectUris: ['https://claude.ai/api/mcp/auth_callback'] });
    expect(normalizeRegistration({ redirect_uris: ['https://x.io/cb'] }).name).toBe('MCP client');
    expect(() => normalizeRegistration({ redirect_uris: [] })).toThrow(OAuthError);
    expect(() => normalizeRegistration({ redirect_uris: ['http://evil.com'] })).toThrow(/https/);
    expect(() => normalizeRegistration({ redirect_uris: ['https://x.io'], grant_types: ['client_credentials'] })).toThrow(OAuthError);
    expect(() => normalizeRegistration({ redirect_uris: ['https://x.io'], token_endpoint_auth_method: 'client_secret_basic' })).toThrow(/public/);
  });

  it('validates authorize requests — fatal before the redirect is trusted', () => {
    const client = { redirectUris: ['https://claude.ai/api/mcp/auth_callback'] };
    const p = {
      responseType: 'code', clientId: 'c', redirectUri: 'https://claude.ai/api/mcp/auth_callback',
      codeChallenge: pkceChallenge(verifier), codeChallengeMethod: 'S256', resource: MCP,
    };
    expect(checkAuthorize(p, client, MCP)).toEqual({ ok: true });
    expect(checkAuthorize(p, null, MCP)).toMatchObject({ ok: false, fatal: true });
    expect(checkAuthorize({ ...p, redirectUri: 'https://evil.com/cb' }, client, MCP)).toMatchObject({ ok: false, fatal: true });
    expect(checkAuthorize({ ...p, codeChallengeMethod: 'plain' }, client, MCP)).toMatchObject({ ok: false, fatal: false, error: 'invalid_request' });
    expect(checkAuthorize({ ...p, responseType: 'token' }, client, MCP)).toMatchObject({ fatal: false, error: 'unsupported_response_type' });
    expect(checkAuthorize({ ...p, resource: 'https://other.com/mcp' }, client, MCP)).toMatchObject({ error: 'invalid_target' });
    expect(checkAuthorize({ ...p, resource: undefined }, client, MCP)).toEqual({ ok: true });
  });

  it('scopes, resources, redirects, bearer prefixes', () => {
    expect(requestedScope('read publish')).toBe('publish');
    expect(requestedScope(undefined)).toBe('read');
    expect(resourceOk(`${MCP}/`, MCP)).toBe(true);
    expect(withParams('https://claude.ai/cb?x=1', { code: 'a', state: 's', error: undefined })).toBe('https://claude.ai/cb?x=1&code=a&state=s');
    expect(bearerFrom('Bearer ca_oat_abc')).toBe('ca_oat_abc');
    expect(bearerFrom('Bearer ca_ort_abc')).toBeNull();
  });

  it('builds discovery metadata', () => {
    const a = authServerMetadata('https://apps.codentra.pk');
    expect(a.issuer).toBe('https://apps.codentra.pk');
    expect(a.code_challenge_methods_supported).toEqual(['S256']);
    expect(a.registration_endpoint).toBe('https://apps.codentra.pk/api/oauth/register');
    expect(protectedResourceMetadata('https://apps.codentra.pk').resource).toBe(MCP);
  });
});
