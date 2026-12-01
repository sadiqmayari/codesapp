import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { ProductController } from './product.controller';
import { InventoryV3Controller } from './inventory-v3.controller';
import { ProductService } from './product.service';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { StockOpsController } from './stock-ops.controller';
import { StockOpsService } from './stock-ops.service';
import { ReorderPlannerService } from './reorder-planner.service';
import { InventoryInsightsService } from './inventory-insights.service';

/**
 * Inventory module — a local mirror of the Shopify catalogue enriched with
 * CodesApp-only fields (item code, alias, reorder level, cost) + two-way stock
 * sync. AuthModule provides the JWT strategy/guard; Prisma / FeatureService /
 * JobQueueService come from the @Global CommonModule. Shopify I/O (sync, push,
 * return-restock) runs on the `shopify` job queue in ShopifyService, so this is
 * a leaf module with no commerce-module import (no DI cycle).
 */
@Module({
  imports: [AuthModule, AiModule],
  controllers: [InventoryController, StockOpsController, ProductController, InventoryV3Controller],
  providers: [InventoryService, StockOpsService, ProductService, ReorderPlannerService, InventoryInsightsService],
  exports: [ReorderPlannerService, InventoryInsightsService],
})
export class InventoryModule {}
