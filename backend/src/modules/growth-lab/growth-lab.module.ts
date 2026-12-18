import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { OgModule } from '../og/og.module';
import { GrowthModule } from '../growth/growth.module';
import { BroadcastsModule } from '../broadcasts/broadcasts.module';
import { SocialPublishModule } from '../social-publish/social-publish.module';
import { ShopifyModule } from '../integrations/shopify/shopify.module';
import { StudioImageService } from '../creative-studio/studio-image.service';
import { GrowthLabController } from './growth-lab.controller';
import { GrowthLabService } from './growth-lab.service';
import { GlProfileService } from './services/gl-profile.service';
import { GlGenMeteringService } from './services/gl-gen-metering.service';
import { GlFactsService } from './services/gl-facts.service';
import { GlBrainService } from './services/gl-brain.service';
import { GlActionsService } from './services/gl-actions.service';
import { GlContextService } from './services/gl-context.service';
import { GlSocialService } from './services/gl-social.service';
import { GlCrmService } from './services/gl-crm.service';
import { GlSeoService } from './services/gl-seo.service';
import { GlAdsService } from './services/gl-ads.service';
import { GlLabService } from './services/gl-lab.service';
import { GlProducerService } from './services/gl-producer.service';
import { GlRadarService } from './services/gl-radar.service';
import { GlStrategistService } from './services/gl-strategist.service';
import { GlReviewService } from './services/gl-review.service';
import { GlWorkerService } from './services/gl-worker.service';

/**
 * Growth Lab — the AI marketing team for tenants. Imported only by
 * CompetitorIntelModule (+ BillingModule's lazy invoice hook via GlGenMeteringService).
 */
@Module({
  imports: [AuthModule, AiModule, OgModule, GrowthModule, BroadcastsModule, SocialPublishModule, ShopifyModule],
  controllers: [GrowthLabController],
  providers: [
    StudioImageService,
    GrowthLabService,
    GlProfileService,
    GlGenMeteringService,
    GlFactsService,
    GlBrainService,
    GlActionsService,
    GlContextService,
    GlSocialService,
    GlCrmService,
    GlSeoService,
    GlAdsService,
    GlLabService,
    GlProducerService,
    GlRadarService,
    GlStrategistService,
    GlReviewService,
    GlWorkerService,
  ],
  // Competitor intel builds on the radar, metering and AI pieces.
  exports: [GlRadarService, GlGenMeteringService, GlProfileService, GrowthLabService],
})
export class GrowthLabModule {}
