-- WooCommerce plugin: connection check (last order received / refused) + installed version.
ALTER TABLE `shopify_stores`
  ADD COLUMN `last_webhook_at` DATETIME(3) NULL,
  ADD COLUMN `webhook_refused_at` DATETIME(3) NULL,
  ADD COLUMN `plugin_version` VARCHAR(20) NULL;
