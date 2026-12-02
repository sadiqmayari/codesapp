import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { InboxModule } from '../inbox/inbox.module';
import { CommissionsModule } from '../commissions/commissions.module';
import { GamificationModule } from '../gamification/gamification.module';
import { InternalChatModule } from '../internal-chat/internal-chat.module';
import { PerformanceController } from './performance.controller';
import { PerformanceService } from './performance.service';
import { PerformanceCoachService } from './performance-coach.service';
import { PerformanceWorkerService } from './performance-worker.service';

/**
 * Performance hub (LEAF — nothing imports it). The metric engine itself is
 * AgentPerformanceService in the @Global CommonModule so analytics, dashboard
 * and gamification can use it without importing this module.
 */
@Module({
  imports: [AuthModule, AiModule, InboxModule, CommissionsModule, GamificationModule, InternalChatModule],
  controllers: [PerformanceController],
  providers: [PerformanceService, PerformanceCoachService, PerformanceWorkerService],
})
export class PerformanceModule {}
