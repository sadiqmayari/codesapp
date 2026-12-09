import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHmac } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';

export const AGENCY_REFRESH_COOKIE = 'ag_refresh_token';

export interface AgencyTokenPayload {
  sub: number; // agency_users.id
  agencyId: number;
  kind: 'agency';
  role: string;
  tv: number;
}

/** What PartnerJwtGuard puts on req.agency. */
export interface AgencyCtx {
  userId: number;
  agencyId: number;
  role: 'agency_owner' | 'agency_member';
  email: string;
  name: string;
}

/**
 * Agency portal sign-in. Tokens are signed with keys DERIVED from the app
 * secrets (HMAC with a fixed label), so an agency token can never pass the
 * tenant / super-admin JWT checks and a tenant token never passes the
 * partner guard — agency user ids and tenant user ids live in different tables.
 */
@Injectable()
export class AgencyAuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {
    const base = this.config.get<string>('JWT_SECRET') ?? '';
    const baseRefresh = this.config.get<string>('JWT_REFRESH_SECRET') ?? base;
    if (!base) throw new Error('[AgencyAuthService] JWT_SECRET is not set.');
    this.accessSecret = createHmac('sha256', base).update('codesapp-agency-portal-access').digest('hex');
    this.refreshSecret = createHmac('sha256', baseRefresh).update('codesapp-agency-portal-refresh').digest('hex');
  }

  private cookieOpts() {
    return {
      httpOnly: true,
      secure: this.config.get('NODE_ENV') === 'production',
      sameSite: 'lax' as const,
      path: '/',
    };
  }

  private issue(u: { id: number; agency_id: number; role: string; token_version: number }, res: any) {
    const payload: AgencyTokenPayload = { sub: u.id, agencyId: u.agency_id, kind: 'agency', role: u.role, tv: u.token_version };
    const accessToken = this.jwt.sign(payload, { secret: this.accessSecret, expiresIn: '2h' });
    const refresh = this.jwt.sign(payload, { secret: this.refreshSecret, expiresIn: '7d' });
    res.cookie(AGENCY_REFRESH_COOKIE, refresh, { ...this.cookieOpts(), maxAge: 7 * 24 * 60 * 60 * 1000 });
    return { accessToken };
  }

  async login(emailRaw: string, password: string, res: any) {
    const email = String(emailRaw || '').trim().toLowerCase();
    const u = await this.prisma.agencyUser.findUnique({
      where: { email },
      include: { agency: { select: { status: true } } },
    });
    // Same message for every failure (no account enumeration).
    const ok = u ? await bcrypt.compare(password || '', u.password_hash) : false;
    if (!u || !ok || u.status !== 'active') {
      throw new UnauthorizedException('Invalid email or password');
    }
    // Only AFTER a correct password do we say why an application can't sign in.
    if (u.agency.status === 'pending') {
      throw new UnauthorizedException({
        message: 'Your partner application is being reviewed. We’ll email you as soon as it’s approved.',
        code: 'AWAITING_APPROVAL',
      });
    }
    if (u.agency.status === 'rejected') {
      throw new UnauthorizedException({
        message: 'Your partner application wasn’t approved. Reply to our email if you’d like to talk about it.',
        code: 'APPLICATION_REJECTED',
      });
    }
    if (u.agency.status !== 'active') throw new UnauthorizedException('Invalid email or password');
    await this.prisma.agencyUser.update({ where: { id: u.id }, data: { last_login_at: new Date() } });
    return this.issue(u, res);
  }

  async refresh(token: string | undefined, res: any) {
    if (!token) throw new UnauthorizedException('No session');
    let p: AgencyTokenPayload;
    try {
      p = this.jwt.verify(token, { secret: this.refreshSecret });
    } catch {
      throw new UnauthorizedException('Invalid session');
    }
    if (p.kind !== 'agency') throw new UnauthorizedException('Invalid session');
    const u = await this.prisma.agencyUser.findUnique({
      where: { id: p.sub },
      include: { agency: { select: { status: true } } },
    });
    if (!u || u.status !== 'active' || u.agency.status !== 'active' || u.token_version !== p.tv) {
      throw new UnauthorizedException('Session expired');
    }
    return this.issue(u, res);
  }

  logout(res: any) {
    res.clearCookie(AGENCY_REFRESH_COOKIE, this.cookieOpts());
    return { ok: true };
  }

  /** Verify an access token → context, or throw 401. Used by PartnerJwtGuard. */
  async verifyAccess(token: string): Promise<AgencyCtx> {
    let p: AgencyTokenPayload;
    try {
      p = this.jwt.verify(token, { secret: this.accessSecret });
    } catch {
      throw new UnauthorizedException();
    }
    if (p?.kind !== 'agency' || !p.sub || !p.agencyId) throw new UnauthorizedException();
    const u = await this.prisma.agencyUser.findUnique({
      where: { id: p.sub },
      include: { agency: { select: { status: true } } },
    });
    if (!u || u.agency_id !== p.agencyId || u.status !== 'active' || u.agency.status !== 'active' || u.token_version !== p.tv) {
      throw new UnauthorizedException('Session expired');
    }
    return {
      userId: u.id,
      agencyId: u.agency_id,
      role: u.role === 'agency_owner' ? 'agency_owner' : 'agency_member',
      email: u.email,
      name: u.name,
    };
  }
}
