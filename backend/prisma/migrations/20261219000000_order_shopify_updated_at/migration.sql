-- Shopifys own updated_at for each mirrored order: an older webhook that
-- arrives after a newer one is skipped instead of overwriting newer data.
ALTER TABLE `shopify_orders` ADD COLUMN `shopify_updated_at` DATETIME(3) NULL;
