import { InventoryModule } from '../inventory/inventory.module';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ShopifyModule } from '../integrations/shopify/shopify.module';
import { AiModule } from '../ai/ai.module';
import { GrowthController } from './growth.controller';
import { GrowthCronController } from './growth-cron.controller';
import { GrowthService } from './growth.service';
import { MetaAdapter } from './platforms/meta/meta.adapter';
import { GoogleAdsAdapter } from './platforms/google/google.adapter';
import { TikTokOAuthService } from './platforms/tiktok/tiktok-oauth.service';
import { MetaAdsOAuthService } from './platforms/meta/meta-oauth.service';
import { TikTokWriter } from './platforms/tiktok/tiktok.writer';
import { GoogleAdsWriter } from './platforms/google/google.writer';
import { GoogleOAuthService } from './platforms/google/google-oauth.service';
import { YoutubeService } from './services/youtube.service';
import { TikTokAdsAdapter } from './platforms/tiktok/tiktok.adapter';
import { SnapAdsAdapter } from './platforms/snap/snap.adapter';
import { PlatformRegistry } from './platforms/platform-registry';
import { AdAccountsService } from './services/ad-accounts.service';
import { AdSyncService } from './services/ad-sync.service';
import { FxService } from './services/fx.service';
import { GrowthVersionService } from './services/growth-version.service';
import { GrowthFactsService } from './services/growth-facts.service';
import { GrowthQueryService } from './services/growth-query.service';
import { GrowthForecastService } from './services/growth-forecast.service';
import { GrowthOpportunityService } from './services/growth-opportunity.service';
import { GrowthAiService } from './services/growth-ai.service';
import { GrowthExploreService } from './services/growth-explore.service';
import { GrowthRulesService } from './services/growth-rules.service';
import { GrowthPlaybooksService } from './services/growth-playbooks.service';
import { CapiService } from './services/capi.service';
import { MariaDbStore } from './store/mariadb.store';
import { ClickHouseStore } from './store/clickhouse.store';
import { GrowthMirrorService } from './store/growth-mirror.service';
import { MetaWriter } from './platforms/meta/meta.writer';
import { AdManageService } from './services/ad-manage.service';
import { AdCreateService } from './services/ad-create.service';
import { GrowthTargetService } from './services/growth-target.service';
import { GrowthPostsService } from './services/growth-posts.service';
import { GrowthTikTokPostsService } from './services/growth-tiktok-posts.service';
import { TikTokPosts } from './platforms/tiktok/tiktok.posts';
import { GrowthYoutubePostsService } from './services/growth-youtube-posts.service';
import { GooglePosts } from './platforms/google/google.posts';
import { GrowthDrivePostsService } from './services/growth-drive-posts.service';
import { GrowthLooksService } from './services/growth-looks.service';
import { GrowthPlanService } from './targets/growth-plan.service';
import { PlanBriefService } from './targets/plan-brief.service';
import { ContentModule } from '../content/content.module';

/**
 * Growth (formerly "Ad Report"): the parent module for multi-platform ads,
 * attribution, profit, forecasting and AI. Sub-areas live under
 * modules/growth/{platforms,attribution,store,metrics,services}.
 */
@Module({
  imports: [AuthModule, ShopifyModule, AiModule, InventoryModule, ContentModule],
  controllers: [GrowthController, GrowthCronController],
  providers: [
    GrowthService,
    MetaAdapter,
    GoogleAdsAdapter,
    TikTokAdsAdapter,
    TikTokOAuthService,
    MetaAdsOAuthService,
    TikTokWriter,
    GoogleAdsWriter,
    GoogleOAuthService,
    YoutubeService,
    SnapAdsAdapter,
    PlatformRegistry,
    AdAccountsService,
    AdSyncService,
    FxService,
    GrowthVersionService,
    GrowthFactsService,
    GrowthQueryService,
    GrowthForecastService,
    GrowthOpportunityService,
    GrowthAiService,
    GrowthExploreService,
    GrowthRulesService,
    GrowthPlaybooksService,
    CapiService,
    MariaDbStore,
    ClickHouseStore,
    GrowthMirrorService,
    MetaWriter,
    AdManageService,
    AdCreateService,
    GrowthTargetService,
    GrowthPlanService,
    PlanBriefService,
    GrowthPostsService,
    GrowthTikTokPostsService,
    TikTokPosts,
    GrowthYoutubePostsService,
    GooglePosts,
    GrowthLooksService, GrowthDrivePostsService,
  ],
  // Growth Lab (modules/growth-lab) reads numbers and changes ads through these.
  exports: [GrowthExploreService, GrowthRulesService, GrowthPlaybooksService, GrowthQueryService, GrowthOpportunityService, GrowthTargetService, GrowthPlanService, PlanBriefService, AdManageService, AdCreateService, AdAccountsService],
})
export class GrowthModule {}
