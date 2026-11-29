-- Customer registry v2 (Dec-2026). Additive only.
-- Per-person returns / cancels / gross + first order, contact status + opt-out,
-- erase marker. Index so a person's orders are found without scanning the tenant.
ALTER TABLE `customers` ADD COLUMN `gross_value` DECIMAL(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE `customers` ADD COLUMN `returned_count` INTEGER NOT NULL DEFAULT 0;
ALTER TABLE `customers` ADD COLUMN `cancelled_count` INTEGER NOT NULL DEFAULT 0;
ALTER TABLE `customers` ADD COLUMN `first_order_at` DATETIME(3) NULL;
ALTER TABLE `customers` ADD COLUMN `contact_status` VARCHAR(16) NULL;
ALTER TABLE `customers` ADD COLUMN `opted_out_at` DATETIME(3) NULL;
ALTER TABLE `customers` ADD COLUMN `erased_at` DATETIME(3) NULL;

CREATE INDEX `shopify_orders_company_id_phone_idx` ON `shopify_orders`(`company_id`, `phone`);
