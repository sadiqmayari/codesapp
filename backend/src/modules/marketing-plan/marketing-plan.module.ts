import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GrowthModule } from '../growth/growth.module';
import { ContentModule } from '../content/content.module';
import { InventoryModule } from '../inventory/inventory.module';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';
import { MarketingPlanController } from './marketing-plan.controller';
import { MarketingPlanService } from './marketing-plan.service';

/** Marketing plan (scorecard, learnings, calendar). A leaf: nothing imports it. */
@Module({
  imports: [AuthModule, GrowthModule, InventoryModule, ContentModule],
  controllers: [CalendarController, MarketingPlanController],
  providers: [MarketingPlanService, CalendarService],
})
export class MarketingPlanModule {}
