import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureService } from '../../common/services/feature.service';
import { AccessService } from '../../common/services/access.service';
import { Scope } from './mcp-protocol';
import {
  ACCESS_PREFIX, ACCESS_TTL_S, AuthorizeParams, checkAuthorize, CODE_TTL_S, newClientId, normalizeRegistration, OAuthError, randomToken,
  REFRESH_PREFIX, REFRESH_TTL_DAYS, requestedScope, sha256hex, verifyPkce, withParams,
} from './oauth';

export interface OAuthUser {
  userId: number;
  companyId: number;
  role: string;
  agencySession?: unknown;
  impersonated?: unknown;
}

/**
 * OAuth 2.1 authorization server for the MCP endpoint (claude.ai connectors).
 * Public clients only (PKCE S256). A connected app = one `mcp_tokens` row
 * (kind 'oauth'): its access token rotates hourly, its refresh token rotates on
 * every use, and re-using an old refresh token revokes the whole grant.
 */
@Injectable()
export class McpOAuthService {
  private readonly logger = new Logger(McpOAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly feature: FeatureService,
    private readonly access: AccessService,
  ) {}

  origin(): string {
    return (this.config.get<string>('APP_URL') ?? 'https://apps.codentra.pk').replace(/\/+$/, '');
  }

  mcpUrl(): string {
    return `${this.origin()}/api/mcp`;
  }

  // ── registration (RFC 7591) ───────────────────────────────────────────────
  async register(raw: unknown) {
    const { name, redirectUris } = normalizeRegistration(raw);
    const clientId = newClientId();
    const row = await this.prisma.oAuthClient.create({ data: { client_id: clientId, name, redirect_uris: redirectUris as Prisma.InputJsonValue } });
    return {
      client_id: clientId,
      client_id_issued_at: Math.floor(row.created_at.getTime() / 1000),
      client_name: name,
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }

  private async client(clientId: string) {
    if (!clientId || clientId.length > 64) return null;
    const c = await this.prisma.oAuthClient.findUnique({ where: { client_id: clientId } });
    return c ? { name: c.name, redirectUris: (Array.isArray(c.redirect_uris) ? c.redirect_uris : []).map(String) } : null;
  }

  // ── authorize (consent page calls these with the person's session) ─────────
  private async assertCanConnect(u: OAuthUser) {
    if (u.agencySession || u.impersonated) throw new ForbiddenException('Connect Claude from your own CodesApp login, not an agency or support session.');
    if (!['owner', 'admin'].includes(String(u.role))) throw new ForbiddenException('Only owners and admins can connect Claude to CodesApp.');
    if (!(await this.feature.enabled(u.companyId, 'growth'))) throw new ForbiddenException('Growth is not switched on for this workspace.');
  }

  private async canPublish(u: OAuthUser): Promise<boolean> {
    if (!(await this.feature.enabled(u.companyId, 'growth_publish'))) return false;
    const acc = await this.access.forUserId(u.userId);
    return !!acc && !acc.settings.viewOnly && (acc.permissions as string[]).includes('growth.manage');
  }

  /** What the consent page shows. Fatal problems are shown there, never sent to an unverified address. */
  async authorizeInfo(u: OAuthUser, p: AuthorizeParams) {
    const client = await this.client(p.clientId);
    const check = checkAuthorize(p, client, this.mcpUrl());
    if (!check.ok) {
      if (check.fatal) throw new OAuthError(check.error, check.description);
      return { redirectError: withParams(p.redirectUri, { error: check.error, error_description: check.description, state: p.state }) };
    }
    await this.assertCanConnect(u);
    const [company, user, publishAllowed] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: u.companyId }, select: { company_name: true } }),
      this.prisma.user.findUnique({ where: { id: u.userId }, select: { name: true, email: true } }),
      this.canPublish(u),
    ]);
    return {
      clientName: client!.name,
      redirectHost: new URL(p.redirectUri).host,
      workspace: company?.company_name ?? '',
      user: user?.name || user?.email || '',
      requestedScope: requestedScope(p.scope),
      publishAllowed,
      denyUrl: withParams(p.redirectUri, { error: 'access_denied', error_description: 'The owner said no', state: p.state }),
    };
  }

  async approve(u: OAuthUser, p: AuthorizeParams, scope: Scope) {
    const client = await this.client(p.clientId);
    const check = checkAuthorize(p, client, this.mcpUrl());
    if (!check.ok) throw new OAuthError(check.error, check.description);
    await this.assertCanConnect(u);
    if (scope === 'publish' && !(await this.canPublish(u))) throw new ForbiddenException('You are not allowed to let Claude publish ad changes.');
    const code = randomToken('ca_code_');
    await this.prisma.oAuthCode.create({
      data: {
        code_hash: sha256hex(code),
        client_id: p.clientId,
        company_id: u.companyId,
        user_id: u.userId,
        scope,
        redirect_uri: p.redirectUri,
        code_challenge: p.codeChallenge,
        expires_at: new Date(Date.now() + CODE_TTL_S * 1000),
      },
    });
    await this.prisma.auditLog
      .create({ data: { company_id: u.companyId, user_id: u.userId, action: 'mcp.oauth_approved', entity: 'mcp_token', metadata: { client: client!.name, clientId: p.clientId, scope } } })
      .catch(() => undefined);
    return { redirect: withParams(p.redirectUri, { code, state: p.state }) };
  }

  // ── token endpoint ─────────────────────────────────────────────────────────
  async token(body: Record<string, unknown>) {
    const grant = String(body.grant_type ?? '');
    if (grant === 'authorization_code') return this.exchangeCode(body);
    if (grant === 'refresh_token') return this.refresh(body);
    throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token');
  }

  private issue() {
    const access = randomToken(ACCESS_PREFIX);
    const refresh = randomToken(REFRESH_PREFIX);
    return {
      access,
      refresh,
      data: {
        token_hash: sha256hex(access),
        hint: access.slice(-4),
        expires_at: new Date(Date.now() + ACCESS_TTL_S * 1000),
        refresh_hash: sha256hex(refresh),
        refresh_expires_at: new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000),
      },
    };
  }

  private response(access: string, refresh: string, scope: string) {
    return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL_S, refresh_token: refresh, scope };
  }

  private async exchangeCode(b: Record<string, unknown>) {
    const code = String(b.code ?? '');
    const clientId = String(b.client_id ?? '');
    if (!code) throw new OAuthError('invalid_request', 'code is required');
    // Claim the code atomically: a second exchange of the same code fails.
    const row = await this.prisma.oAuthCode.findUnique({ where: { code_hash: sha256hex(code) } });
    if (!row) throw new OAuthError('invalid_grant', 'Unknown code');
    const claimed = await this.prisma.oAuthCode.updateMany({ where: { id: row.id, used_at: null }, data: { used_at: new Date() } });
    if (!claimed.count) {
      // RFC 6749 §4.1.2: a reused code revokes what it issued.
      await this.prisma.mcpToken.updateMany({ where: { kind: 'oauth', client_id: row.client_id, user_id: row.user_id, created_at: { gte: row.created_at }, revoked_at: null }, data: { revoked_at: new Date() } });
      throw new OAuthError('invalid_grant', 'This code was already used');
    }
    if (row.expires_at < new Date()) throw new OAuthError('invalid_grant', 'The code expired — connect again');
    if (clientId && clientId !== row.client_id) throw new OAuthError('invalid_grant', 'Code was issued to another client');
    if (String(b.redirect_uri ?? row.redirect_uri) !== row.redirect_uri) throw new OAuthError('invalid_grant', 'redirect_uri does not match');
    if (!verifyPkce(b.code_verifier, row.code_challenge)) throw new OAuthError('invalid_grant', 'PKCE check failed');

    const client = await this.prisma.oAuthClient.findUnique({ where: { client_id: row.client_id }, select: { name: true } });
    const t = this.issue();
    await this.prisma.$transaction([
      // One live grant per person × app: reconnecting replaces the old one.
      this.prisma.mcpToken.updateMany({ where: { kind: 'oauth', client_id: row.client_id, user_id: row.user_id, company_id: row.company_id, revoked_at: null }, data: { revoked_at: new Date() } }),
      this.prisma.mcpToken.create({
        data: { company_id: row.company_id, user_id: row.user_id, name: (client?.name ?? 'Connected app').slice(0, 80), scope: row.scope, kind: 'oauth', client_id: row.client_id, ...t.data },
      }),
      this.prisma.oAuthClient.update({ where: { client_id: row.client_id }, data: { last_used_at: new Date() } }),
    ]);
    return this.response(t.access, t.refresh, row.scope);
  }

  private async refresh(b: Record<string, unknown>) {
    const token = String(b.refresh_token ?? '');
    if (!token.startsWith(REFRESH_PREFIX)) throw new OAuthError('invalid_grant', 'Unknown refresh token');
    const hash = sha256hex(token);
    const row = await this.prisma.mcpToken.findUnique({ where: { refresh_hash: hash } });
    if (!row) {
      // A refresh token that was already rotated = possibly stolen: end that grant.
      const reused = await this.prisma.mcpToken.findFirst({ where: { prev_refresh_hash: hash, revoked_at: null } });
      if (reused) {
        await this.prisma.mcpToken.update({ where: { id: reused.id }, data: { revoked_at: new Date() } });
        this.logger.warn(`mcp oauth: refresh token reuse on grant ${reused.id} — revoked`);
      }
      throw new OAuthError('invalid_grant', 'Unknown refresh token');
    }
    if (row.revoked_at || row.kind !== 'oauth') throw new OAuthError('invalid_grant', 'This connection was removed — connect again');
    if (!row.refresh_expires_at || row.refresh_expires_at < new Date()) throw new OAuthError('invalid_grant', 'The connection expired — connect again');
    if (b.client_id && String(b.client_id) !== row.client_id) throw new OAuthError('invalid_grant', 'Refresh token was issued to another client');
    const t = this.issue();
    const done = await this.prisma.mcpToken.updateMany({
      where: { id: row.id, refresh_hash: hash, revoked_at: null },
      data: { ...t.data, prev_refresh_hash: hash },
    });
    if (!done.count) throw new OAuthError('invalid_grant', 'Refresh token already used');
    return this.response(t.access, t.refresh, row.scope);
  }

  /** RFC 7009: always 200; revokes the grant behind an access or refresh token. */
  async revoke(body: Record<string, unknown>) {
    const token = String(body.token ?? '');
    if (!token) return { ok: true };
    const hash = sha256hex(token);
    await this.prisma.mcpToken.updateMany({ where: { kind: 'oauth', revoked_at: null, OR: [{ token_hash: hash }, { refresh_hash: hash }] }, data: { revoked_at: new Date() } });
    return { ok: true };
  }
}
