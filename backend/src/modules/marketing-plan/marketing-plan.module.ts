import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GrowthModule } from '../growth/growth.module';
import { MarketingPlanController } from './marketing-plan.controller';
import { MarketingPlanService } from './marketing-plan.service';

/** Marketing plan (scorecard, learnings). A leaf: nothing imports it. */
@Module({
  imports: [AuthModule, GrowthModule],
  controllers: [MarketingPlanController],
  providers: [MarketingPlanService],
})
export class MarketingPlanModule {}
