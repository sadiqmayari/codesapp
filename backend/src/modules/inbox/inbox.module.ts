import { CoexistenceService } from './coexistence/coexistence.service';
import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsageMeteringModule } from '../usage-metering/usage-metering.module';
import { BotsModule } from '../bots/bots.module';
import { WebhooksModule } from '../webhooks/webhooks.module';
// InboxModule → AiModule is safe: AiModule imports only AuthModule (no path back
// to Inbox), so this does NOT form the AiModule→InboxModule cycle we avoid
// elsewhere. Gives the inbox on-demand voice-note transcription + AI metering.
import { AiModule } from '../ai/ai.module';
import { InboxController } from './inbox.controller';
import { InboxService } from './inbox.service';
import { InboxGateway } from './inbox.gateway';
import { MetaClientService } from './meta-client.service';
import { MetaWebhookController } from './meta-webhook.controller';
import { MetaWebhookService } from './meta-webhook.service';
import { WhatsAppNumbersController } from './whatsapp-numbers.controller';
import { WsJwtGuard } from './ws-jwt.guard';
import { MetaSocialService } from './meta-social/meta-social.service';
import { MetaSocialController } from './meta-social/meta-social.controller';

import { PrVerifyService } from './pr-verify.service';
@Module({
  imports: [
    AuthModule,
    UsageMeteringModule,
    WebhooksModule,
    AiModule,
    forwardRef(() => BotsModule),
    // (Inbox is also pulled by BillingModule via forwardRef so the
    // LimitNotifierService can emit `usage.warning` via InboxGateway.
    // No reciprocal forwardRef needed here — Nest resolves the cycle from
    // the side that declared forwardRef.)
  ],
  controllers: [
    InboxController,
    MetaWebhookController,
    WhatsAppNumbersController,
    MetaSocialController,
  ],
  providers: [
    InboxService,
    InboxGateway,
    MetaClientService,
    MetaWebhookService,
    WsJwtGuard,
    MetaSocialService,
    CoexistenceService,
    PrVerifyService,
  ],
  exports: [InboxService, InboxGateway, MetaClientService, MetaSocialService],
})
export class InboxModule {}
