import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformSettingService } from './platform-setting.service';
import { CacheService } from './cache.service';
import {
  FeatureOverride,
  MODULE_REGISTRY,
  ModuleKey,
  PlatformFeature,
} from '../features/feature.constants';
import { resolveModules, ModuleRow, ModuleSource } from '../features/resolve-modules';

const MODULES_TTL_S = 60;
// Mirrors PUBLIC_PRICING_CACHE_KEY in modules/public/public.service.ts.
const PUBLIC_PRICING_KEY = 'public:pricing';
// Web and worker each keep their own 60 s cache. A super-admin grant change
// runs in the web process, so it is broadcast here and every process drops its
// copy at once (a switched-off module must stop in seconds, not a minute).
const INVALIDATE_CHANNEL = 'codesapp:features:invalidate';

/** Effective module map for a tenant + super-admin limits. */
export interface CompanyModules {
  modules: Record<ModuleKey, boolean>;
  /** Where each module's value comes from (override / plan / legacy / off). */
  source: Record<ModuleKey, ModuleSource>;
  /** Super-admin seat cap for WhatsApp calling (null = no cap). */
  callsMaxAgents: number | null;
}

/**
 * Unified resolver for the feature governance model
 * (see common/features/feature.constants.ts).
 *
 * MODULE GRANTS (super-admin authoritative, per tenant) resolve through
 * `modules()` / `enabled()` — ONE cached read of companies.feature_overrides
 * (+ the legacy content/pr/inventory columns). Workers use `companiesWith()`.
 * Call `invalidate(companyId)` after any write to those columns.
 */
@Injectable()
export class FeatureService implements OnModuleDestroy {
  private pub: Redis | null = null;
  private sub: Redis | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly platformSetting: PlatformSettingService,
    private readonly cache: CacheService,
  ) {
    const url = process.env.REDIS_URL;
    if (!url) return;
    try {
      const opts = { maxRetriesPerRequest: null, enableOfflineQueue: false } as const;
      this.pub = new Redis(url, opts);
      this.pub.on('error', () => undefined);
      this.sub = new Redis(url, opts);
      this.sub.on('error', () => undefined);
      void this.sub.subscribe(INVALIDATE_CHANNEL).catch(() => undefined);
      this.sub.on('message', (_ch, msg) => {
        if (msg === 'pricing') {
          this.cache.del(PUBLIC_PRICING_KEY);
          return;
        }
        const id = Number(msg);
        if (Number.isFinite(id)) this.dropLocal(id);
      });
    } catch {
      this.pub = this.sub = null;
    }
  }

  onModuleDestroy() {
    this.pub?.disconnect();
    this.sub?.disconnect();
  }

  private key(companyId: number) {
    return `features:${companyId}`;
  }

  /**
   * Drop EVERY per-company cache that depends on the plan, overrides or
   * modules, in this process. The plan-limit, usage-action, webhook and
   * broadcast gates all cache 5 min and used to stay stale after a plan edit
   * (and only the process that made the change ever cleared anything).
   */
  private dropLocal(companyId: number) {
    this.cache.del(this.key(companyId));
    this.cache.del(this.cache.subscriptionKey(companyId));
    this.cache.del(`webhook-feature:${companyId}`);
    this.cache.del(`broadcast-plan:${companyId}`);
    this.cache.del(`usage-action:${companyId}`);
  }

  /**
   * Call after ANY write to a company's plan, overrides, limits, usage-limit
   * action or modules. Clears web + worker (Redis broadcast).
   */
  invalidate(companyId: number): void {
    this.dropLocal(companyId);
    void this.pub?.publish(INVALIDATE_CHANNEL, String(companyId)).catch(() => undefined);
  }

  /** A plan row changed: every company on it + the public pricing cache. */
  async invalidatePlan(planId: number): Promise<void> {
    this.invalidatePricing();
    const rows = await this.prisma.company.findMany({
      where: { subscription_id: planId },
      select: { id: true },
    });
    for (const r of rows) this.invalidate(r.id);
  }

  invalidatePricing(): void {
    this.cache.del(PUBLIC_PRICING_KEY);
    void this.pub?.publish(INVALIDATE_CHANNEL, 'pricing').catch(() => undefined);
  }

  /** Pure resolution of one company row → effective module map. */
  static resolve(row: ModuleRow): CompanyModules {
    return resolveModules(row);
  }

  async companyModules(companyId: number): Promise<CompanyModules> {
    const hit = this.cache.get<CompanyModules>(this.key(companyId));
    if (hit) return hit;
    const row = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: {
        feature_overrides: true,
        content_enabled: true,
        pr_enabled: true,
        inventory_enabled: true,
        subscription: { select: { modules: true } },
      },
    });
    const out = row
      ? FeatureService.resolve({ ...row, planModules: row.subscription?.modules })
      : FeatureService.resolve({ feature_overrides: null });
    this.cache.set(this.key(companyId), out, MODULES_TTL_S);
    return out;
  }

  async modules(companyId: number): Promise<Record<ModuleKey, boolean>> {
    return (await this.companyModules(companyId)).modules;
  }

  async enabled(companyId: number, key: ModuleKey): Promise<boolean> {
    return (await this.modules(companyId))[key] === true;
  }

  /**
   * Company ids that have `key` granted — for background schedulers, so a
   * switched-off module's jobs stop. One query per tick.
   */
  async companiesWith(key: ModuleKey): Promise<Set<number>> {
    const rows = await this.prisma.company.findMany({
      select: {
        id: true,
        feature_overrides: true,
        content_enabled: true,
        pr_enabled: true,
        inventory_enabled: true,
        subscription: { select: { modules: true } },
      },
    });
    const out = new Set<number>();
    for (const r of rows) {
      if (FeatureService.resolve({ ...r, planModules: r.subscription?.modules }).modules[key]) out.add(r.id);
    }
    return out;
  }

  /**
   * Super-admin per-tenant force value (companies.feature_overrides[feature]).
   * Returns 'on' | 'off' to force, or null for normal resolution.
   */
  async getOverride(
    companyId: number,
    feature: PlatformFeature,
  ): Promise<FeatureOverride | null> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { feature_overrides: true },
    });
    const map = (company?.feature_overrides ?? null) as Record<
      string,
      unknown
    > | null;
    const v = map?.[feature];
    return v === 'on' || v === 'off' ? v : null;
  }

  /**
   * Effective on/off for proactive Shopify->WhatsApp notifications:
   *   override ?? (plan.proactive_notifications AND company.proactive_notifications_enabled).
   */
  async proactiveNotificationsEnabled(companyId: number): Promise<boolean> {
    const override = await this.getOverride(
      companyId,
      'proactive_notifications',
    );
    if (override) return override === 'on';

    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: {
        proactive_notifications_enabled: true,
        subscription: { select: { proactive_notifications: true } },
      },
    });
    if (!company) return false;
    const planOn = company.subscription?.proactive_notifications ?? false;
    const tenantOn = company.proactive_notifications_enabled;
    return planOn && tenantOn;
  }

  /** Content module: override ?? companies.content_enabled. */
  contentEnabled(companyId: number): Promise<boolean> {
    return this.enabled(companyId, 'content');
  }

  /** PR module: override ?? companies.pr_enabled. */
  prEnabled(companyId: number): Promise<boolean> {
    return this.enabled(companyId, 'pr');
  }

  /** Inventory module: override ?? companies.inventory_enabled. */
  inventoryEnabled(companyId: number): Promise<boolean> {
    return this.enabled(companyId, 'inventory');
  }
}
