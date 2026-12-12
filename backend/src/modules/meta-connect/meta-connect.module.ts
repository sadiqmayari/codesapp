import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InboxModule } from '../inbox/inbox.module';
import { MetaConnectController } from './meta-connect.controller';
import { MetaConnectService } from './meta-connect.service';

/** Connect with Facebook (Embedded Signup + Page/Instagram) — a LEAF module. */
@Module({
  imports: [AuthModule, InboxModule],
  controllers: [MetaConnectController],
  providers: [MetaConnectService],
})
export class MetaConnectModule {}
