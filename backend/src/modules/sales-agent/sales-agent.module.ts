import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { OgModule } from '../og/og.module';
import { SalesAgentController, SalesUnsubscribeController } from './sales-agent.controller';
import { SalesAgentService } from './sales-agent.service';

/** Super-admin sales autopilot. LEAF module — nothing imports it. */
@Module({
  imports: [AuthModule, AiModule, OgModule],
  controllers: [SalesAgentController, SalesUnsubscribeController],
  providers: [SalesAgentService],
})
export class SalesAgentModule {}
