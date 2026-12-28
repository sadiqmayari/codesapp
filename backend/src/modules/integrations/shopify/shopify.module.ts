import { Module } from '@nestjs/common';
import { InboxModule } from '../../inbox/inbox.module';
import { UsageMeteringModule } from '../../usage-metering/usage-metering.module';
import { AiModule } from '../../ai/ai.module';
import { TicketsModule } from '../../tickets/tickets.module';
import { ShopifyService } from './shopify.service';
import { ShopifyTokenService } from './shopify-token.service';
import { ShopifyOrderSyncService } from './shopify-order-sync.service';
import { ShopifyController } from './shopify.controller';
import { SettingsShopifyController } from './settings-shopify.controller';
import { ShopifyTenantWebhookController } from './shopify-tenant-webhook.controller';
import { ShopifyOrdersController } from './shopify-orders.controller';
import { ShopifyCronController } from './shopify-cron.controller';
import { ShopifyInventoryService } from './shopify-inventory.service';
import { ProductPublishService } from './product-publish.service';
// Provider-agnostic commerce layer (Shopify + WooCommerce). Placed inside this
// module so the resolver can inject ShopifyService + WooCommerceService without
// a module cycle (the AI agent + couriers consume the resolver, exported below).
import { WooCommerceService } from '../commerce/woocommerce.service';
import { CommerceResolverService } from '../commerce/commerce-provider.resolver';
import { WooCommerceWebhookController } from '../commerce/woocommerce-webhook.controller';
import { WooPluginController, WooPluginPublicController } from '../commerce/woo-plugin.controller';
import { WooPluginService } from '../commerce/woo-plugin.service';

// AiModule import is safe (it depends only on AuthModule — no path back to
// Shopify). The auto-order worker is reached from BotsModule via the `ai-order`
// job queue, NOT a module import, so no BotsModule↔InboxModule↔ShopifyModule
// cycle is created.
@Module({
  imports: [
    InboxModule,
    UsageMeteringModule,
    AiModule,
    TicketsModule,
  ],
  providers: [
    ShopifyService,
    ShopifyTokenService,
    ShopifyOrderSyncService,
    WooCommerceService,
    WooPluginService,
    CommerceResolverService,
    ShopifyInventoryService,
    ProductPublishService,
  ],
  // CouriersModule consumes ShopifyService.processNotify to raise the
  // `address_issue` customer notification, and ShopifyOrderSyncService to read
  // the orders mirror for the fulfilment queue. One-directional — ShopifyModule
  // does not import CouriersModule, so no DI cycle. CommerceResolverService is
  // exported so CouriersModule can cancel/return orders provider-agnostically.
  exports: [
    ShopifyService,
    ShopifyTokenService,
    ShopifyOrderSyncService,
    CommerceResolverService,
    ShopifyInventoryService,
    // AiAgentModule: nightly per-store AI knowledge re-sync for Woo stores.
    WooCommerceService,
  ],
  controllers: [
    ShopifyController,
    SettingsShopifyController,
    ShopifyTenantWebhookController,
    ShopifyOrdersController,
    ShopifyCronController,
    WooCommerceWebhookController,
    WooPluginController,
    WooPluginPublicController,
  ],
})
export class ShopifyModule {}
