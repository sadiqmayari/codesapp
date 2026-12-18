import { BadRequestException, Body, Controller, Get, HttpCode, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request, Response } from 'express';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { McpOAuthService, OAuthUser } from './mcp-oauth.service';
import { AuthorizeParams, OAuthError } from './oauth';

class AuthorizeQueryDto {
  @IsString() @MaxLength(20) response_type!: string;
  @IsString() @MaxLength(64) client_id!: string;
  @IsString() @MaxLength(500) redirect_uri!: string;
  @IsString() @MaxLength(128) code_challenge!: string;
  @IsString() @MaxLength(10) code_challenge_method!: string;
  @IsOptional() @IsString() @MaxLength(500) state?: string;
  @IsOptional() @IsString() @MaxLength(200) scope?: string;
  @IsOptional() @IsString() @MaxLength(500) resource?: string;
}

class ApproveDto extends AuthorizeQueryDto {
  @IsIn(['read', 'publish']) grant_scope!: 'read' | 'publish';
}

const params = (q: AuthorizeQueryDto): AuthorizeParams => ({
  responseType: q.response_type,
  clientId: q.client_id,
  redirectUri: q.redirect_uri,
  codeChallenge: q.code_challenge,
  codeChallengeMethod: q.code_challenge_method,
  state: q.state,
  scope: q.scope,
  resource: q.resource,
});

/**
 * OAuth answers in RFC 6749 shape (never the app envelope), no caching.
 * Resolves to void on purpose: returning the express `res` from a @Res()
 * handler makes the global serializer walk it and break the socket.
 */
async function send(res: Response, fn: () => Promise<unknown>, okStatus = 200): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const out = await fn();
    res.status(okStatus).json(out);
  } catch (e) {
    if (e instanceof OAuthError) res.status(e.status).json({ error: e.code, error_description: e.message });
    else
      res.status(500).json({
        error: 'server_error',
        error_description: 'Something went wrong',
      });
  }
}

/** Public OAuth endpoints (machine-to-machine): registration, token, revocation. */
@Controller('oauth')
export class McpOAuthPublicController {
  constructor(private readonly oauth: McpOAuthService) {}

  @Post('register')
  @UseGuards(RateLimitGuard)
  @RateLimit('oauth-register', 20, 3600)
  register(@Req() req: Request, @Res() res: Response): Promise<void> {
    return send(res, () => this.oauth.register(req.body), 201);
  }

  @Post('token')
  @UseGuards(RateLimitGuard)
  @RateLimit('oauth-token', 120, 600)
  token(@Req() req: Request, @Res() res: Response): Promise<void> {
    return send(res, () => this.oauth.token((req.body ?? {}) as Record<string, unknown>));
  }

  @Post('revoke')
  @HttpCode(200)
  revoke(@Req() req: Request, @Res() res: Response): Promise<void> {
    return send(res, () => this.oauth.revoke((req.body ?? {}) as Record<string, unknown>));
  }
}

/** The consent page (/oauth/authorize) calls these with the person's CodesApp session. */
@Controller('oauth/authorize')
@UseGuards(AuthGuard('jwt'), TenantGuard)
export class McpOAuthConsentController {
  constructor(private readonly oauth: McpOAuthService) {}

  @Get()
  async info(@CurrentUser() u: OAuthUser, @Query() q: AuthorizeQueryDto) {
    return this.wrap(() => this.oauth.authorizeInfo(u, params(q)));
  }

  @Post()
  async approve(@CurrentUser() u: OAuthUser, @Body() dto: ApproveDto) {
    return this.wrap(() => this.oauth.approve(u, params(dto), dto.grant_scope));
  }

  /** OAuthError → 400 with its plain message (the page shows it). */
  private async wrap<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof OAuthError) throw new BadRequestException(e.message);
      throw e;
    }
  }
}
