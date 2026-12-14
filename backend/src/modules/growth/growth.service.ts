import { TikTokOAuthService } from './platforms/tiktok/tiktok-oauth.service';
import { MetaAdsOAuthService } from './platforms/meta/meta-oauth.service';
import { GoogleOAuthService } from './platforms/google/google-oauth.service';
import { serializeGoogleToken } from './platforms/google/google-ads.client';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JobQueueService } from '../../common/services/job-queue.service';
import { ShopifyOrderSyncService } from '../integrations/shopify/shopify-order-sync.service';
import { METRICS } from './metrics/catalog';
import { CHANNEL_LABEL, MODELS, WINDOWS } from './attribution/attribution';
import { AdAccountsService } from './services/ad-accounts.service';
import { AdSyncService } from './services/ad-sync.service';
import { GrowthFactsService } from './services/growth-facts.service';
import { GrowthQueryService } from './services/growth-query.service';
import { GrowthForecastService } from './services/growth-forecast.service';
import { GrowthOpportunityService } from './services/growth-opportunity.service';
import { GrowthAiService } from './services/growth-ai.service';
import { GrowthMirrorService } from './store/growth-mirror.service';
import { GrowthVersionService } from './services/growth-version.service';
import { ConnectAdAccountDto } from './dtos/growth.dto';

/** Thin facade the controller talks to; business logic lives in the services. */
@Injectable()
export class GrowthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly orderSync: ShopifyOrderSyncService,
    private readonly facts: GrowthFactsService,
    private readonly mirror: GrowthMirrorService,
    private readonly version: GrowthVersionService,
    readonly accounts: AdAccountsService,
    readonly sync: AdSyncService,
    readonly query: GrowthQueryService,
    readonly forecast: GrowthForecastService,
    readonly opportunities: GrowthOpportunityService,
    readonly ai: GrowthAiService,
    private readonly tiktokOAuth: TikTokOAuthService,
    private readonly metaOAuth: MetaAdsOAuthService,
    private readonly googleOAuth: GoogleOAuthService,
  ) {}

  catalog() {
    return { metrics: METRICS, models: MODELS, windows: WINDOWS, channels: CHANNEL_LABEL };
  }

  async status(companyId: number) {
    const [facts, touch, accounts] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<{ c: bigint; m: Date | null }>>(
        'SELECT COUNT(*) c, MAX(updated_at) m FROM growth_order_facts WHERE company_id = ?',
        companyId,
      ),
      this.prisma.orderTouchpoint.count({ where: { company_id: companyId } }),
      this.accounts.list(companyId),
    ]);
    return {
      store: this.mirror.storeFor(companyId),
      clickhouse: this.mirror.status(),
      dataVersion: this.version.get(companyId),
      facts: { orders: Number(facts[0]?.c ?? 0), lastBuiltAt: facts[0]?.m ?? null },
      touchpoints: touch,
      baseCurrency: accounts.baseCurrency,
      platforms: accounts.platforms,
      accounts: accounts.accounts,
    };
  }

  async connect(companyId: number, dto: ConnectAdAccountDto) {
    const acc = await this.accounts.connect(companyId, dto);
    await this.sync.request(acc.id, 90); // backfill 90 days of history right away
    return acc;
  }

  /** Connect the advertisers picked after "Connect with TikTok" (token parked server-side by TikTokOAuthService). */
  async connectTikTok(companyId: number, dto: { pickId: string; advertiserIds: string[]; storeId?: number | null }) {
    const pick = await this.tiktokOAuth.takePick(companyId, dto.pickId);
    const allowed = new Set(pick.advertisers.map((a) => a.id));
    const connected: number[] = [];
    const failed: Array<{ advertiserId: string; error: string }> = [];
    for (const id of [...new Set(dto.advertiserIds)]) {
      if (!allowed.has(id)) {
        failed.push({ advertiserId: id, error: 'Not part of this TikTok sign-in.' });
        continue;
      }
      try {
        const acc = await this.connect(companyId, { platform: 'tiktok', externalId: id, token: pick.token, storeId: dto.storeId ?? null });
        connected.push(acc.id);
      } catch (e) {
        failed.push({ advertiserId: id, error: (e as Error).message });
      }
    }
    return { connected: connected.length, failed };
  }

  /** Connect the Meta ad accounts picked after "Connect with Facebook" (token parked server-side by MetaAdsOAuthService). */
  async connectMeta(companyId: number, dto: { pickId: string; accountIds: string[]; storeId?: number | null }) {
    const pick = await this.metaOAuth.takePick(companyId, dto.pickId);
    const allowed = new Set(pick.accounts.map((a) => a.id));
    const connected: number[] = [];
    const failed: Array<{ accountId: string; error: string }> = [];
    for (const raw of [...new Set(dto.accountIds)]) {
      const id = raw.replace(/^act_/, '');
      if (!allowed.has(id)) {
        failed.push({ accountId: raw, error: 'Not part of this Facebook sign-in.' });
        continue;
      }
      try {
        const acc = await this.connect(companyId, { platform: 'meta', externalId: id, token: pick.token, storeId: dto.storeId ?? null });
        connected.push(acc.id);
      } catch (e) {
        failed.push({ accountId: raw, error: (e as Error).message });
      }
    }
    return { connected: connected.length, failed };
  }

  /** Connect the Google Ads accounts picked after "Connect with Google" (refresh token parked server-side). */
  async connectGoogle(companyId: number, dto: { pickId: string; customerIds: string[]; storeId?: number | null }) {
    const pick = await this.googleOAuth.takePick(companyId, dto.pickId, 'ads');
    const rows = new Map((pick.accounts ?? []).filter((a) => !a.isManager).map((a) => [a.customerId, a]));
    const connected: number[] = [];
    const failed: Array<{ customerId: string; error: string }> = [];
    for (const raw of [...new Set(dto.customerIds)]) {
      const id = raw.replace(/\D/g, '');
      const row = rows.get(id);
      if (!row) {
        failed.push({ customerId: raw, error: 'Not part of this Google sign-in (or a manager account).' });
        continue;
      }
      try {
        const token = serializeGoogleToken({ r: pick.refresh, l: row.loginCustomerId, c: id });
        const acc = await this.connect(companyId, { platform: 'google', externalId: id, token, storeId: dto.storeId ?? null });
        connected.push(acc.id);
      } catch (e) {
        failed.push({ customerId: raw, error: (e as Error).message });
      }
    }
    return { connected: connected.length, failed };
  }

  async disconnect(companyId: number, id: number) {
    const r = await this.accounts.disconnect(companyId, id);
    this.version.bump(companyId, 'spend');
    await this.mirror.enqueue(companyId, 'full');
    return r;
  }

  async rebuild(companyId: number) {
    await this.facts.enqueue(companyId, 'full');
    return { started: true };
  }

  backfillAttribution(companyId: number) {
    return this.orderSync.backfillAttribution(companyId, 90);
  }

  backfillFinancials(companyId: number) {
    return this.orderSync.backfillFinancials(companyId);
  }

  financialsCoverage(companyId: number) {
    return this.orderSync.financialsCoverage(companyId);
  }

  /** Background catalogue sync (pulls Shopify cost per item → COGS). */
  async syncCogs(companyId: number) {
    await this.jobs.enqueue(
      'shopify',
      { kind: 'syncInventory', companyId, storeId: null },
      { dedupKey: `inv-sync:${companyId}:primary`, maxAttempts: 1 },
    );
    return { started: true };
  }
}
