import { Module } from '@nestjs/common';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';
import { PublicLeadsService } from './public-leads.service';
import { PublicOtpService } from './public-otp.service';
import { InboxModule } from '../inbox/inbox.module';

@Module({
  imports: [InboxModule],
  controllers: [PublicController],
  providers: [PublicService, PublicLeadsService, PublicOtpService],
})
export class PublicModule {}
