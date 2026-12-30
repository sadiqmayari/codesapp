import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InboxModule } from '../inbox/inbox.module';
import { UsageMeteringModule } from '../usage-metering/usage-metering.module';
import { SendApiPublicController } from './send-api-public.controller';
import { SendApiSettingsController } from './send-api-settings.controller';
import { SendApiService } from './send-api.service';

/** Sending API (LEAF): tenants' own systems send WhatsApp templates. */
@Module({
  imports: [AuthModule, InboxModule, UsageMeteringModule],
  controllers: [SendApiPublicController, SendApiSettingsController],
  providers: [SendApiService],
})
export class SendApiModule {}
