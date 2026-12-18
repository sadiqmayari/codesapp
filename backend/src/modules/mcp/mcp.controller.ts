import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request, Response } from 'express';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ModuleGuard } from '../../common/guards/module.guard';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { PRIVILEGED } from '../../common/auth/roles';
import { McpAuthError, McpService } from './mcp.service';
import { McpOAuthService } from './mcp-oauth.service';
import { isNotification, parseMessage, RPC, rpcError } from './mcp-protocol';

class CreateMcpTokenDto {
  @IsString()
  @MaxLength(80)
  name!: string;

  @IsIn(['read', 'publish'])
  scope!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  expiresDays?: number | null;
}

/**
 * The MCP endpoint itself: POST /api/mcp (Streamable HTTP, stateless JSON
 * responses). Authenticated by a CodesApp personal access token
 * (`Authorization: Bearer ca_mcp_…`), NOT the app's JWT. Raw JSON-RPC via
 * @Res() so the global { success, data } envelope never wraps it.
 */
@Controller('mcp')
export class McpEndpointController {
  constructor(
    private readonly mcp: McpService,
    private readonly oauth: McpOAuthService,
  ) {}

  @Post()
  async rpc(@Req() req: Request, @Res() res: Response): Promise<void> {
    let ctx;
    try {
      ctx = await this.mcp.authenticate(req.headers.authorization);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unauthorized';
      if (e instanceof McpAuthError) {
        // RFC 9728: tells OAuth clients (claude.ai) where to find the authorization server.
        const meta = `${this.oauth.origin()}/.well-known/oauth-protected-resource/api/mcp`;
        res.setHeader('WWW-Authenticate', `Bearer realm="codesapp", error="invalid_token", resource_metadata="${meta}"`);
        res.status(401).json(rpcError(null, RPC.INVALID_REQUEST, msg));
        return;
      }
      res.status(429).json(rpcError(null, RPC.INVALID_REQUEST, msg));
      return;
    }
    const body = req.body as unknown;
    const one = async (m: unknown) => {
      const p = parseMessage(m);
      if ('error' in p) return p.error;
      if (isNotification(p.req)) return null; // e.g. notifications/initialized
      try {
        return await this.mcp.handle(ctx, p.req);
      } catch (e) {
        return rpcError(p.req.id ?? null, RPC.INTERNAL, e instanceof Error ? e.message : 'Internal error');
      }
    };
    if (Array.isArray(body)) {
      if (!body.length) {
        res.status(400).json(rpcError(null, RPC.INVALID_REQUEST, 'Empty batch'));
        return;
      }
      const out = (await Promise.all(body.slice(0, 20).map(one))).filter(Boolean);
      if (out.length) res.status(200).json(out);
      else res.status(202).end();
      return;
    }
    if (body == null || typeof body !== 'object') {
      res.status(400).json(rpcError(null, RPC.PARSE, 'Send one JSON-RPC message as JSON'));
      return;
    }
    const out = await one(body);
    if (out) res.status(200).json(out);
    else res.status(202).end();
  }

  /** No server-initiated stream: this server answers every request directly. */
  @Get()
  stream(@Res() res: Response): void {
    res.setHeader('Allow', 'POST');
    res.status(405).json({
      error: 'This MCP server does not open an event stream. POST JSON-RPC messages.',
    });
  }

  @Delete()
  end(@Res() res: Response): void {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Stateless server — there is no session to end.' });
  }
}

/** Token management (in the app): owner/admin with Growth. */
@Controller('mcp/tokens')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...PRIVILEGED)
@RequireModule('growth')
export class McpTokensController {
  constructor(private readonly mcp: McpService) {}

  @Get()
  list(@CurrentUser() u: { companyId: number }) {
    return this.mcp.listTokens(u.companyId);
  }

  @Post()
  create(@CurrentUser() u: { companyId: number; userId: number }, @Body() dto: CreateMcpTokenDto) {
    return this.mcp.createToken(u.companyId, u.userId, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  revoke(@CurrentUser() u: { companyId: number; userId: number }, @Param('id', ParseIntPipe) id: number) {
    return this.mcp.revokeToken(u.companyId, u.userId, id);
  }
}
