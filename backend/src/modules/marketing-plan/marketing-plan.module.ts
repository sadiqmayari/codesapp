import { Module } from '@nestjs/common';
import { InboxModule } from '../inbox/inbox.module';
import { AuthModule } from '../auth/auth.module';
import { GrowthModule } from '../growth/growth.module';
import { ContentModule } from '../content/content.module';
import { InventoryModule } from '../inventory/inventory.module';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';
import { MarketingPlanController } from './marketing-plan.controller';
import { MarketingPlanService } from './marketing-plan.service';
import { ReachService } from './reach.service';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';

/** Marketing plan (scorecard, calendar, weekly review, learnings). A leaf: nothing imports it. */
@Module({
  imports: [AuthModule, InboxModule, GrowthModule, InventoryModule, ContentModule],
  controllers: [ReviewController, CalendarController, MarketingPlanController],
  providers: [MarketingPlanService, CalendarService, ReviewService, ReachService],
})
export class MarketingPlanModule {}
