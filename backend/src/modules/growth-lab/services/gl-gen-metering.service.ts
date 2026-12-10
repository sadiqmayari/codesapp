import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { PlatformSettingService } from '../../../common/services/platform-setting.service';
import { GL_DEFAULT_GEN_CAP_CENTS } from '../growth-lab.constants';

export type GenProvider = 'heygen' | 'higgsfield' | 'elevenlabs' | 'openai' | 'adlibrary' | 'render';

/**
 * Creative generation + competitor-data metering (CodesApp keys, resold).
 * Cost is stored RAW in micro-dollars; the invoice applies the AI markup
 * (ai_price_multiplier) like AI usage. The monthly cap = super-admin ceiling
 * (companies.gl_gen_cap_cents ?? platform default) that the tenant can only
 * lower (settings.monthlyGenCapCents).
 */
@Injectable()
export class GlGenMeteringService {
  private readonly logger = new Logger(GlGenMeteringService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformSettingService,
  ) {}

  /** Platform kill switch per provider: platform setting gl_provider_<name> = 'off'. */
  async providerOn(provider: GenProvider): Promise<boolean> {
    const v = await this.platform.get(`gl_provider_${provider}`, 'on').catch(() => 'on');
    return v !== 'off';
  }

  async ceilingCents(companyId: number, tenantCapCents = 0): Promise<number> {
    const co = await this.prisma.company.findUnique({ where: { id: companyId }, select: { gl_gen_cap_cents: true } });
    const platformDefault = Number(await this.platform.get('gl_default_gen_cap_cents', '').catch(() => ''));
    const ceiling = co?.gl_gen_cap_cents ?? (Number.isFinite(platformDefault) && platformDefault > 0 ? platformDefault : GL_DEFAULT_GEN_CAP_CENTS);
    return tenantCapCents > 0 ? Math.min(ceiling, tenantCapCents) : ceiling;
  }

  period(d = new Date()): string {
    return d.toISOString().slice(0, 7);
  }

  async monthSpentMicros(companyId: number, period = this.period()): Promise<number> {
    const r = await this.prisma.glGenUsage.aggregate({ where: { company_id: companyId, period }, _sum: { cost_micros: true } });
    return Number(r._sum.cost_micros ?? 0);
  }

  /** Throws 403 when the month's cap would be passed by `estimateMicros`. */
  async assertBudget(companyId: number, estimateMicros: number, tenantCapCents = 0): Promise<void> {
    const capMicros = (await this.ceilingCents(companyId, tenantCapCents)) * 10_000;
    const spent = await this.monthSpentMicros(companyId);
    if (spent + estimateMicros > capMicros) {
      throw new ForbiddenException(`This month's creative budget ($${(capMicros / 1e6).toFixed(2)}) is used up.`);
    }
  }

  async record(companyId: number, provider: GenProvider, kind: string, units: number, costMicros: number, assetId: number | null = null) {
    try {
      await this.prisma.glGenUsage.create({
        data: { company_id: companyId, period: this.period(), provider, kind: kind.slice(0, 32), units, cost_micros: BigInt(Math.max(0, Math.round(costMicros))), asset_id: assetId },
      });
    } catch (e) {
      this.logger.warn(`gen usage record failed co=${companyId}: ${(e as Error).message}`);
    }
  }

  /** Sum of raw generation cost in [from, to) — the invoice line. */
  async sumCostMicros(companyId: number, from: Date, to: Date): Promise<number> {
    const r = await this.prisma.glGenUsage.aggregate({
      where: { company_id: companyId, created_at: { gte: from, lt: to } },
      _sum: { cost_micros: true },
    });
    return Number(r._sum.cost_micros ?? 0);
  }

  async usageSummary(companyId: number, tenantCapCents = 0) {
    const period = this.period();
    const [rows, capCents] = await Promise.all([
      this.prisma.glGenUsage.groupBy({ by: ['provider'], where: { company_id: companyId, period }, _sum: { cost_micros: true, units: true } }),
      this.ceilingCents(companyId, tenantCapCents),
    ]);
    const byProvider = rows.map((r) => ({ provider: r.provider, costMicros: Number(r._sum.cost_micros ?? 0), units: Number(r._sum.units ?? 0) }));
    const spentMicros = byProvider.reduce((a, r) => a + r.costMicros, 0);
    return { period, spentMicros, capCents, byProvider };
  }
}
