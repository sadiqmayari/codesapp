-- Targets per brand (a list of products over one or more stores) and per product.
CREATE TABLE `plan_brands` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `kind` VARCHAR(10) NOT NULL DEFAULT 'products',
  `store_id` INTEGER NOT NULL DEFAULT 0,
  `position` INTEGER NOT NULL DEFAULT 0,
  `archived_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `plan_brands_company_id_name_key`(`company_id`, `name`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `plan_brand_products` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `brand_id` INTEGER NOT NULL,
  `product_key` VARCHAR(191) NOT NULL,
  UNIQUE INDEX `plan_brand_products_company_id_product_key_key`(`company_id`, `product_key`),
  INDEX `plan_brand_products_brand_id_idx`(`brand_id`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `brand_targets` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `brand_id` INTEGER NOT NULL,
  `month` VARCHAR(7) NOT NULL,
  `basis` VARCHAR(5) NOT NULL DEFAULT 'net',
  `amount` DECIMAL(14, 2) NULL,
  `keep_rate` DECIMAL(6, 4) NULL,
  `ad_ratio` DECIMAL(6, 4) NULL,
  `reach_target` BIGINT NULL,
  `content_target` INTEGER NULL,
  `updated_by` INTEGER NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `brand_targets_company_id_brand_id_month_key`(`company_id`, `brand_id`, `month`),
  INDEX `brand_targets_company_id_month_idx`(`company_id`, `month`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `product_targets` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `brand_id` INTEGER NOT NULL,
  `month` VARCHAR(7) NOT NULL,
  `product_key` VARCHAR(191) NOT NULL,
  `product_keys` JSON NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `units` INTEGER NOT NULL,
  `ad_budget` DECIMAL(14, 2) NULL,
  `avg_price` DECIMAL(14, 2) NOT NULL DEFAULT 0,
  `sizes` JSON NULL,
  `updated_by` INTEGER NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `product_targets_company_id_month_product_key_key`(`company_id`, `month`, `product_key`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `target_changes` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `user_id` INTEGER NULL,
  `kind` VARCHAR(10) NOT NULL,
  `ref` VARCHAR(191) NOT NULL,
  `brand_id` INTEGER NOT NULL,
  `month` VARCHAR(7) NOT NULL,
  `label` VARCHAR(255) NOT NULL,
  `old_value` JSON NULL,
  `new_value` JSON NULL,
  `undone_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `target_changes_company_id_id_idx`(`company_id`, `id`),
  PRIMARY KEY (`id`)
);

-- What an ad sells when its link doesn't say so; confirmed by a person.
CREATE TABLE `ad_product_links` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `level` VARCHAR(8) NOT NULL,
  `external_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(255) NULL,
  `product_key` VARCHAR(191) NULL,
  `title` VARCHAR(255) NULL,
  `brand_id` INTEGER NULL,
  `created_by` INTEGER NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `ad_product_links_company_id_level_external_id_key`(`company_id`, `level`, `external_id`),
  PRIMARY KEY (`id`)
);

-- Row written from the brand targets (their net sum), not typed in Growth.
ALTER TABLE `sales_targets` ADD COLUMN `from_plan` BOOLEAN NOT NULL DEFAULT false;
