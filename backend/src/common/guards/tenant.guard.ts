import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CompanyStatusService } from '../services/company-status.service';
import { CAN_KEY } from '../decorators/can.decorator';
import { Access, Perm, VIEW_ONLY_WRITE_ALLOW } from '../auth/access';
import { agencySessionBlock } from '../../modules/agencies/agency-math';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly companyStatus: CompanyStatusService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const user = req.user;

    if (!user?.companyId) {
      throw new ForbiddenException('No company context');
    }

    // Was a raw company.findUnique on EVERY authenticated request — a per-request
    // DB round-trip that added up under multi-agent load. CompanyStatusService
    // caches the active flag (30s TTL, invalidated on suspend/reactivate), so
    // this is now a memory hit on the hot path. Same semantics: only 'active'
    // companies pass.
    if (!(await this.companyStatus.isActive(user.companyId))) {
      throw new ForbiddenException('Company account is not active');
    }

    // Agency partners: an agency "Open workspace" session operates the
    // workspace but never changes billing, the team or saved credentials.
    if (user.agencySession) {
      const why = agencySessionBlock(req.method, String(req.originalUrl || req.url || ''));
      if (why) throw new ForbiddenException({ message: why, code: 'AGENCY_SESSION' });
    }

    const access: Access | undefined = user.access;
    if (access) {
      // Roles & access v2: a view-only person (Manager) changes nothing —
      // except their own sign-in, attendance and team chat.
      if (access.settings.viewOnly && !READ_METHODS.has(String(req.method).toUpperCase())) {
        const path = String(req.originalUrl || req.url || '').split('?')[0];
        if (!VIEW_ONLY_WRITE_ALLOW.some((p) => path.startsWith(p))) {
          throw new ForbiddenException({ message: 'Your role can view but not change anything.', code: 'VIEW_ONLY' });
        }
      }
      const need = this.reflector.getAllAndOverride<Perm[] | undefined>(CAN_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (need?.length && !need.some((p) => access.permissions.includes(p))) {
        throw new ForbiddenException({ message: 'Your role doesn’t include this. Ask an admin to add it.', code: 'NO_PERMISSION' });
      }
    }

    req.companyId = user.companyId;
    return true;
  }
}
