-- Bundles added to an order through an item edit. Shopify keeps no group for
-- them, so CodesApp remembers which order lines belong together.
ALTER TABLE `shopify_orders` ADD COLUMN `bundle_groups` JSON NULL;
