/**
 * OAuth 2.1 for the CodesApp MCP server (what claude.ai custom connectors and
 * other MCP clients use): discovery metadata (RFC 9728 + RFC 8414), dynamic
 * client registration (RFC 7591), authorization code + PKCE S256, refresh
 * token rotation. PURE + unit-tested (oauth.spec.ts).
 */
import { createHash, randomBytes } from 'crypto';
import { Scope } from './mcp-protocol';

export const ACCESS_TTL_S = 3600;
export const REFRESH_TTL_DAYS = 60;
export const CODE_TTL_S = 600;
export const ACCESS_PREFIX = 'ca_oat_';
export const REFRESH_PREFIX = 'ca_ort_';
export const MAX_REDIRECTS = 5;

export class OAuthError extends Error {
  constructor(readonly code: string, message: string, readonly status = 400) {
    super(message);
  }
}

export const randomToken = (prefix: string) => `${prefix}${randomBytes(32).toString('base64url')}`;
export const sha256hex = (v: string) => createHash('sha256').update(v).digest('hex');
export const newClientId = () => `ca_client_${randomBytes(12).toString('hex')}`;

/** PKCE S256: base64url(sha256(verifier)). */
export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function verifyPkce(verifier: unknown, challenge: string): boolean {
  const v = String(verifier ?? '');
  // RFC 7636: 43–128 chars of [A-Z a-z 0-9 - . _ ~]
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(v)) return false;
  return pkceChallenge(v) === challenge;
}

/** https anywhere; plain http only for a client on this machine (localhost / 127.0.0.1 / [::1]). No fragments. */
export function validRedirect(uri: string): boolean {
  if (uri.length > 500) return false;
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.hash) return false;
  if (u.protocol === 'https:') return true;
  return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
}

export function normalizeRegistration(raw: unknown): { name: string; redirectUris: string[] } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const uris = Array.isArray(r.redirect_uris) ? [...new Set(r.redirect_uris.map(String))] : [];
  if (!uris.length) throw new OAuthError('invalid_redirect_uri', 'redirect_uris is required');
  if (uris.length > MAX_REDIRECTS) throw new OAuthError('invalid_redirect_uri', `At most ${MAX_REDIRECTS} redirect_uris`);
  const bad = uris.filter((u) => !validRedirect(u));
  if (bad.length) throw new OAuthError('invalid_redirect_uri', `Redirect URIs must be https (or http on localhost): ${bad.join(', ').slice(0, 200)}`);
  const grants = Array.isArray(r.grant_types) ? r.grant_types.map(String) : ['authorization_code'];
  if (grants.some((g) => g !== 'authorization_code' && g !== 'refresh_token')) {
    throw new OAuthError('invalid_client_metadata', 'Only authorization_code and refresh_token grants are supported');
  }
  const auth = r.token_endpoint_auth_method == null ? 'none' : String(r.token_endpoint_auth_method);
  if (auth !== 'none') throw new OAuthError('invalid_client_metadata', 'Only public clients (token_endpoint_auth_method "none") with PKCE are supported');
  const name = String(r.client_name ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80) || 'MCP client';
  return { name, redirectUris: uris };
}

/** Requested scope string → the scope to offer (unknown words ignored; default read). */
export function requestedScope(scope: unknown): Scope {
  const words = String(scope ?? '').split(/\s+/);
  return words.includes('publish') ? 'publish' : 'read';
}

/** The resource indicator must be our MCP endpoint (or absent). */
export function resourceOk(resource: unknown, mcpUrl: string): boolean {
  if (resource == null || resource === '') return true;
  return String(resource).replace(/\/+$/, '') === mcpUrl.replace(/\/+$/, '');
}

/** Append params to a redirect URI (keeps its own query). */
export function withParams(uri: string, params: Record<string, string | undefined>): string {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
  return u.toString();
}

export interface AuthorizeParams {
  responseType: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  state?: string;
  scope?: string;
  resource?: string;
}

/**
 * Check an authorize request against the registered client. Errors before the
 * redirect URI is trusted are returned as `fatal` (shown on our page, never
 * redirected); later errors go back to the client.
 */
export function checkAuthorize(
  p: AuthorizeParams,
  client: { redirectUris: string[] } | null,
  mcpUrl: string,
): { ok: true } | { ok: false; fatal: boolean; error: string; description: string } {
  if (!client) return { ok: false, fatal: true, error: 'invalid_client', description: 'This app is not registered with CodesApp. Remove the connector and add it again.' };
  if (!client.redirectUris.includes(p.redirectUri)) return { ok: false, fatal: true, error: 'invalid_request', description: 'The return address does not match the one this app registered.' };
  if (p.responseType !== 'code') return { ok: false, fatal: false, error: 'unsupported_response_type', description: 'Only response_type=code is supported' };
  if (p.codeChallengeMethod !== 'S256' || !/^[A-Za-z0-9\-_]{43}$/.test(p.codeChallenge)) return { ok: false, fatal: false, error: 'invalid_request', description: 'PKCE with S256 is required' };
  if (!resourceOk(p.resource, mcpUrl)) return { ok: false, fatal: false, error: 'invalid_target', description: 'Unknown resource' };
  return { ok: true };
}

/** RFC 8414 + RFC 9728 documents (the Next routes serve the same JSON). */
export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ['read', 'publish'],
    service_documentation: `${origin}/growth/connections`,
  };
}

export function protectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}/api/mcp`,
    authorization_servers: [origin],
    scopes_supported: ['read', 'publish'],
    bearer_methods_supported: ['header'],
    resource_name: 'CodesApp',
  };
}
