import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../common/services/cache.service';

/**
 * Broadcasts are a PLAN flag (`subscriptions.broadcasts_enabled`, set in
 * Super-admin → Plans). It used to match the plan NAME (growth/pro/enterprise),
 * so renaming a plan silently granted or removed broadcasts. Cached 5 min;
 * FeatureService.invalidate drops `broadcast-plan:{id}` on any plan change.
 */
@Injectable()
export class BroadcastPlanGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const companyId: number = req.companyId;
    if (!companyId) throw new ForbiddenException('No company context');

    const cacheKey = `broadcast-plan:${companyId}`;
    let allowed = this.cache.get<boolean>(cacheKey);

    if (allowed === undefined) {
      const company = await this.prisma.company.findUnique({
        where: { id: companyId },
        select: { subscription: { select: { broadcasts_enabled: true } } },
      });
      allowed = company?.subscription?.broadcasts_enabled === true;
      this.cache.set(cacheKey, allowed, 300);
    }

    if (!allowed) {
      throw new ForbiddenException(
        "Broadcasts aren't included in your plan. Ask to upgrade from Billing.",
      );
    }
    return true;
  }
}
