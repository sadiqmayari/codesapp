import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { OgModule } from '../og/og.module';
import { InboxModule } from '../inbox/inbox.module';
import { GrowthModule } from '../growth/growth.module';
import { GrowthLabModule } from '../growth-lab/growth-lab.module';
import { CompetitorIntelController } from './competitor-intel.controller';
import { CiTrackerService } from './ci-tracker.service';
import { CiAdsService } from './ci-ads.service';
import { CiSocialService } from './ci-social.service';
import { CiInsightsService } from './ci-insights.service';
import { CiWorkerService } from './ci-worker.service';

/**
 * Competitor intel — competitor stores, products, prices, ads and social,
 * head-to-head with the tenant's own sales, anonymised market benchmarks.
 * LEAF module (grant `competitor_intel`); builds on the Growth Lab radar.
 */
@Module({
  imports: [AuthModule, AiModule, OgModule, InboxModule, GrowthModule, GrowthLabModule],
  controllers: [CompetitorIntelController],
  providers: [CiTrackerService, CiAdsService, CiSocialService, CiInsightsService, CiWorkerService],
})
export class CompetitorIntelModule {}
