-- Smart segments (Dec-2026): auto-created customer segments + product purchases.
ALTER TABLE `segments`
  ADD COLUMN `kind` VARCHAR(16) NOT NULL DEFAULT 'custom',
  ADD COLUMN `system_key` VARCHAR(64) NULL,
  ADD COLUMN `description` VARCHAR(255) NULL,
  ADD COLUMN `enabled` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `stale` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `auto_tag` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `tag` VARCHAR(50) NULL,
  ADD COLUMN `last_count` INT NULL,
  ADD COLUMN `refreshed_at` DATETIME(3) NULL;

CREATE UNIQUE INDEX `segments_company_id_system_key_key` ON `segments`(`company_id`, `system_key`);

ALTER TABLE `companies` ADD COLUMN `segment_settings` JSON NULL;

CREATE TABLE IF NOT EXISTS `customer_products` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `person_key` VARCHAR(32) NOT NULL,
  `product_key` VARCHAR(191) NOT NULL,
  `product_title` VARCHAR(255) NOT NULL,
  `category` VARCHAR(120) NULL,
  `units` INT NOT NULL DEFAULT 0,
  `orders` INT NOT NULL DEFAULT 0,
  `returned_units` INT NOT NULL DEFAULT 0,
  `first_bought_at` DATETIME(3) NULL,
  `last_bought_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `customer_products_company_id_person_key_product_key_key`(`company_id`, `person_key`, `product_key`),
  INDEX `customer_products_company_id_product_key_idx`(`company_id`, `product_key`),
  INDEX `customer_products_company_id_category_idx`(`company_id`, `category`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
