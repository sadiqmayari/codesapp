-- Re-runnable (IF [NOT] EXISTS): a first attempt failed on an over-long index name.
-- Inventory v3 (Dec-2026): CodesApp owns stock + FIFO cost. Additive only,
-- plus one FK rule change (movements survive a deleted store listing).

-- Ledger history must never be deleted with a store listing.
ALTER TABLE `inventory_movements` DROP FOREIGN KEY IF EXISTS `inventory_movements_variant_fk`;
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_variant_id_fkey` FOREIGN KEY IF NOT EXISTS (`variant_id`) REFERENCES `inventory_variants`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `shopify_stores` ADD COLUMN IF NOT EXISTS `app_secret_encrypted` TEXT NULL;

ALTER TABLE `inventory_items` ADD COLUMN IF NOT EXISTS `counted_at` DATETIME(3) NULL;

ALTER TABLE `inventory_cost_history` ADD COLUMN IF NOT EXISTS `effective_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);
UPDATE `inventory_cost_history` SET `effective_at` = `created_at`;
CREATE INDEX IF NOT EXISTS `inventory_cost_history_company_id_item_id_effective_at_idx` ON `inventory_cost_history`(`company_id`, `item_id`, `effective_at`);

ALTER TABLE `goods_receipt_lines` ADD COLUMN IF NOT EXISTS `expiry_on` DATE NULL, ADD COLUMN IF NOT EXISTS `lot_code` VARCHAR(64) NULL;

ALTER TABLE `stock_counts` ADD COLUMN IF NOT EXISTS `mode` VARCHAR(12) NOT NULL DEFAULT 'normal';
ALTER TABLE `stock_count_lines` ADD COLUMN IF NOT EXISTS `unit_cost` DECIMAL(14, 4) NULL, ADD COLUMN IF NOT EXISTS `expiry_on` DATE NULL, ADD COLUMN IF NOT EXISTS `snapshot_at` DATETIME(3) NULL;

ALTER TABLE `purchase_orders` ADD COLUMN IF NOT EXISTS `auto_drafted` BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS `inventory_batches` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `item_id` INTEGER NOT NULL,
  `location_id` INTEGER NOT NULL,
  `source` VARCHAR(16) NOT NULL,
  `source_id` INTEGER NULL,
  `received_at` DATETIME(3) NOT NULL,
  `unit_cost` DECIMAL(14, 4) NOT NULL,
  `qty_in` INTEGER NOT NULL,
  `qty_left` INTEGER NOT NULL,
  `expiry_on` DATE NULL,
  `lot_code` VARCHAR(64) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `inventory_batches_fifo_idx`(`company_id`, `item_id`, `location_id`, `received_at`, `id`),
  INDEX `inventory_batches_company_id_expiry_on_idx`(`company_id`, `expiry_on`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `inventory_batch_moves` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `batch_id` INTEGER NOT NULL,
  `item_id` INTEGER NOT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `ref` VARCHAR(80) NOT NULL,
  `line_key` VARCHAR(160) NOT NULL,
  `shipment_id` INTEGER NULL,
  `qty` INTEGER NOT NULL,
  `unit_cost` DECIMAL(14, 4) NOT NULL,
  `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `inventory_batch_moves_company_id_kind_ref_line_key_batch_id_key`(`company_id`, `kind`, `ref`, `line_key`, `batch_id`),
  INDEX `inventory_batch_moves_company_id_shipment_id_idx`(`company_id`, `shipment_id`),
  INDEX `inventory_batch_moves_company_id_item_id_at_idx`(`company_id`, `item_id`, `at`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `order_line_costs` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `shipment_id` INTEGER NOT NULL,
  `leg` INTEGER NOT NULL DEFAULT 1,
  `order_gid` VARCHAR(120) NOT NULL,
  `variant_gid` VARCHAR(120) NOT NULL,
  `item_id` INTEGER NULL,
  `qty` INTEGER NOT NULL,
  `cost_total` DECIMAL(14, 2) NOT NULL,
  `method` VARCHAR(8) NOT NULL,
  `no_stock_qty` INTEGER NOT NULL DEFAULT 0,
  `replacement` BOOLEAN NOT NULL DEFAULT false,
  `shipped_at` DATETIME(3) NOT NULL,
  `returned_qty` INTEGER NOT NULL DEFAULT 0,
  `returned_cost` DECIMAL(14, 2) NOT NULL DEFAULT 0,
  `returned_at` DATETIME(3) NULL,
  `cancelled_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `order_line_costs_company_id_shipment_id_leg_variant_gid_key`(`company_id`, `shipment_id`, `leg`, `variant_gid`),
  INDEX `order_line_costs_company_id_shipped_at_idx`(`company_id`, `shipped_at`),
  INDEX `order_line_costs_company_id_order_gid_idx`(`company_id`, `order_gid`),
  INDEX `order_line_costs_company_id_returned_at_idx`(`company_id`, `returned_at`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `inventory_holds` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `item_id` INTEGER NOT NULL,
  `location_id` INTEGER NOT NULL,
  `order_gid` VARCHAR(120) NOT NULL,
  `qty` INTEGER NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  `released_at` DATETIME(3) NULL,
  `reason` VARCHAR(20) NULL,
  UNIQUE INDEX `inventory_holds_company_id_order_gid_item_id_key`(`company_id`, `order_gid`, `item_id`),
  INDEX `inventory_holds_company_id_item_id_released_at_idx`(`company_id`, `item_id`, `released_at`),
  INDEX `inventory_holds_company_id_released_at_created_at_idx`(`company_id`, `released_at`, `created_at`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `inventory_item_suppliers` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `item_id` INTEGER NOT NULL,
  `supplier_id` INTEGER NOT NULL,
  `price` DECIMAL(14, 4) NULL,
  `moq` INTEGER NULL,
  `pack_size` INTEGER NULL,
  `lead_days` INTEGER NULL,
  `is_default` BOOLEAN NOT NULL DEFAULT false,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `inventory_item_suppliers_company_id_item_id_supplier_id_key`(`company_id`, `item_id`, `supplier_id`),
  INDEX `inventory_item_suppliers_company_id_supplier_id_idx`(`company_id`, `supplier_id`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `inventory_alerts` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `item_id` INTEGER NOT NULL,
  `location_id` INTEGER NOT NULL DEFAULT 0,
  `kind` VARCHAR(12) NOT NULL,
  `state` VARCHAR(10) NOT NULL DEFAULT 'open',
  `detail` JSON NULL,
  `snooze_until` DATETIME(3) NULL,
  `first_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_fired_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `resolved_at` DATETIME(3) NULL,
  UNIQUE INDEX `inventory_alerts_company_id_item_id_location_id_kind_key`(`company_id`, `item_id`, `location_id`, `kind`),
  INDEX `inventory_alerts_company_id_state_idx`(`company_id`, `state`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `inventory_daily_snapshots` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `day` DATE NOT NULL,
  `item_id` INTEGER NOT NULL,
  `location_id` INTEGER NOT NULL,
  `qty` INTEGER NOT NULL,
  `held` INTEGER NOT NULL DEFAULT 0,
  `value` DECIMAL(14, 2) NOT NULL,
  UNIQUE INDEX `inventory_daily_snapshots_day_item_loc_key`(`company_id`, `day`, `item_id`, `location_id`),
  INDEX `inventory_daily_snapshots_company_id_item_id_day_idx`(`company_id`, `item_id`, `day`),
  PRIMARY KEY (`id`)
);
