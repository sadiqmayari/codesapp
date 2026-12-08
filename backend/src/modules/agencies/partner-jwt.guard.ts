import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SetMetadata } from '@nestjs/common';
import { AgencyAuthService } from './agency-auth.service';

export const AGENCY_OWNER_ONLY = 'agency_owner_only';
/** Route needs the agency_owner role (team management). */
export const AgencyOwnerOnly = () => SetMetadata(AGENCY_OWNER_ONLY, true);

/**
 * Agency portal guard. Accepts ONLY agency tokens (signed with the derived
 * agency key) and puts the context on `req.agency`. Tenant / super-admin
 * tokens fail the signature check here.
 */
@Injectable()
export class PartnerJwtGuard implements CanActivate {
  constructor(
    private readonly auth: AgencyAuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const h = String(req.headers?.authorization || '');
    const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
    if (!token) throw new UnauthorizedException();
    req.agency = await this.auth.verifyAccess(token);
    const ownerOnly = this.reflector.getAllAndOverride<boolean>(AGENCY_OWNER_ONLY, [context.getHandler(), context.getClass()]);
    if (ownerOnly && req.agency.role !== 'agency_owner') {
      throw new ForbiddenException('Only the agency owner can do this.');
    }
    return true;
  }
}
