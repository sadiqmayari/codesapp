import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { AuthModule } from './modules/auth/auth.module';
import { SuperAdminModule } from './modules/super-admin/super-admin.module';
import { UsageMeteringModule } from './modules/usage-metering/usage-metering.module';
import { ShopifyModule } from './modules/integrations/shopify/shopify.module';
import { InboxModule } from './modules/inbox/inbox.module';
import { TeamModule } from './modules/team/team.module';
import { ContactsModule } from './modules/contacts/contacts.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { BroadcastsModule } from './modules/broadcasts/broadcasts.module';
import { BotsModule } from './modules/bots/bots.module';
import { AiAgentModule } from './modules/ai-agent/ai-agent.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { PnlModule } from './modules/pnl/pnl.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { BillingModule } from './modules/billing/billing.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { MetaConnectModule } from './modules/meta-connect/meta-connect.module';
import { CronModule } from './modules/cron/cron.module';
import { SettingsModule } from './modules/settings/settings.module';
import { OgModule } from './modules/og/og.module';
import { CannedRepliesModule } from './modules/canned-replies/canned-replies.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { CommissionsModule } from './modules/commissions/commissions.module';
import { TicketsModule } from './modules/tickets/tickets.module';
import { SocialCommentsModule } from './modules/social-comments/social-comments.module';
import { SocialPublishModule } from './modules/social-publish/social-publish.module';
import { PublicModule } from './modules/public/public.module';
import { SalesAgentModule } from './modules/sales-agent/sales-agent.module';
import { AgenciesModule } from './modules/agencies/agencies.module';
import { CreativeStudioModule } from './modules/creative-studio/creative-studio.module';
import { GrowthLabModule } from './modules/growth-lab/growth-lab.module';
import { CompetitorIntelModule } from './modules/competitor-intel/competitor-intel.module';
import { AiModule } from './modules/ai/ai.module';
import { GamificationModule } from './modules/gamification/gamification.module';
import { PerformanceModule } from './modules/performance/performance.module';
import { CouriersModule } from './modules/couriers/couriers.module';
import { CallsModule } from './modules/calls/calls.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';
import { InternalChatModule } from './modules/internal-chat/internal-chat.module';
import { PublicTrackingModule } from './modules/public-tracking/public-tracking.module';
import { InvoiceImportModule } from './modules/invoice-import/invoice-import.module';
import { ContentModule } from './modules/content/content.module';
import { PrModule } from './modules/pr/pr.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { MarketingPlanModule } from './modules/marketing-plan/marketing-plan.module';
import { GrowthModule } from './modules/growth/growth.module';
import { McpModule } from './modules/mcp/mcp.module';
import { SendApiModule } from './modules/send-api/send-api.module';
import { AppController } from './app.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    PrismaModule,
    CommonModule,
    AuthModule,
    SuperAdminModule,
    UsageMeteringModule,
    ShopifyModule,
    WebhooksModule,
    BillingModule,
    AnalyticsModule,
    DashboardModule,
    PnlModule,
    BotsModule,
    AiAgentModule,
    InboxModule,
    ContactsModule,
    TemplatesModule,
    BroadcastsModule,
    OnboardingModule,
    MetaConnectModule,
    TeamModule,
    CronModule,
    SettingsModule,
    OgModule,
    CannedRepliesModule,
    AttendanceModule,
    CommissionsModule,
    TicketsModule,
    SocialCommentsModule,
    SocialPublishModule,
    PublicModule,
    SalesAgentModule,
    AgenciesModule,
    CreativeStudioModule,
    GrowthLabModule,
    CompetitorIntelModule,
    AiModule,
    GamificationModule,
    PerformanceModule,
    CouriersModule,
    CallsModule,
    PaymentsModule,
    WorkspaceModule,
    InternalChatModule,
    PublicTrackingModule,
    InvoiceImportModule,
    ContentModule,
    PrModule,
    InventoryModule,
    GrowthModule,
    MarketingPlanModule,
    McpModule,
    SendApiModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
