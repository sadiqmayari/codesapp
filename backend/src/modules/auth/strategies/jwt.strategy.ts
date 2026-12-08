import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { agencySessionBlock } from '../../agencies/agency-math';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../../prisma/prisma.service';
import { WorkHoursLockService } from '../../../common/services/work-hours-lock.service';
import { AccessService } from '../../../common/services/access.service';
import { AgencyHooksService } from '../../../common/services/agency-hooks.service';

export interface JwtPayload {
  sub: number;
  companyId: number | null;
  role: string;
  email: string;
  /** users.token_version at issue (absent on legacy tokens = 0). */
  tv?: number;
  /** Set on an agency "Open workspace" token (partner portal → client). */
  agencyId?: number;
  agencyUserId?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly workLock: WorkHoursLockService,
    private readonly accessSvc: AccessService,
    private readonly agencyHooks: AgencyHooksService,
  ) {
    const secret = config.get<string>('JWT_SECRET');
    if (!secret) {
      // Never run with a guessable signing key — fail the boot instead.
      throw new Error('[JwtStrategy] JWT_SECRET is not set. Refusing to start.');
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
      passReqToCallback: true,
    });
  }

  async validate(req: { method?: string; originalUrl?: string; url?: string }, payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true, status: true, role: true, company_id: true, email: true, token_version: true,
        role_template: true, custom_role_id: true, permission_overrides: true,
      },
    });

    if (!user || user.status !== 'active') {
      throw new UnauthorizedException();
    }
    // Super-admin tokens are a separate login (no company) — skip the check.
    if (payload.role !== 'super_admin' && (payload.tv ?? 0) !== user.token_version) {
      throw new UnauthorizedException('Session expired');
    }
    // Agency partners: an agency "Open workspace" token is valid only while
    // the agency still owns the client and the client allows agency access.
    let agencySession: { agencyId: number; agencyUserId: number | null; agencyName: string | null } | undefined;
    if (payload.agencyId) {
      const s = user.company_id ? await this.agencyHooks.session(user.company_id, Number(payload.agencyId)) : null;
      if (!s?.ok) throw new UnauthorizedException('Agency access to this workspace has ended');
      agencySession = { agencyId: Number(payload.agencyId), agencyUserId: payload.agencyUserId ?? null, agencyName: s.name };
      // Every JWT route (incl. ones without TenantGuard, e.g. /auth/*).
      const why = agencySessionBlock(String(req?.method ?? 'GET'), String(req?.originalUrl || req?.url || ''));
      if (why) throw new ForbiddenException({ message: why, code: 'AGENCY_SESSION' });
    } else {
      // "Lock app after shift end" (403 WORK_HOURS_LOCKED; exempt roles skip).
      await this.workLock.assertMayUseApp(user);
    }

    const access = payload.role === 'super_admin' ? undefined : await this.accessSvc.forUser(user);
    return {
      userId: user.id,
      companyId: user.company_id,
      role: user.role,
      email: user.email,
      // Roles & access v2 — effective permissions (role template + extras − removed).
      access: access && agencySession ? this.agencyHooks.capAccess(access) : access,
      agencySession,
    };
  }
}
