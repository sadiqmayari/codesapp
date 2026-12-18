-- Competitor intel: product tracking, change log, daily site/social readings,
-- discovery suggestions; extra columns on the Growth Lab competitor tables.
ALTER TABLE `companies` ADD COLUMN `ci_settings` JSON NULL;

ALTER TABLE `gl_competitors`
  ADD COLUMN `logo` VARCHAR(500) NULL,
  ADD COLUMN `source` VARCHAR(16) NOT NULL DEFAULT 'manual',
  ADD COLUMN `ci_store_at` DATETIME(3) NULL,
  ADD COLUMN `ci_site_at` DATETIME(3) NULL,
  ADD COLUMN `ci_ads_at` DATETIME(3) NULL,
  ADD COLUMN `ci_social_at` DATETIME(3) NULL,
  ADD COLUMN `ci_error` VARCHAR(500) NULL;

ALTER TABLE `gl_competitor_ads`
  ADD COLUMN `ended_at` DATETIME(3) NULL,
  ADD COLUMN `creative_key` VARCHAR(32) NULL,
  ADD COLUMN `hook` VARCHAR(80) NULL,
  ADD COLUMN `copies` INT NOT NULL DEFAULT 1,
  ADD COLUMN `versions` INT NOT NULL DEFAULT 1,
  ADD COLUMN `strength` INT NULL,
  ADD COLUMN `label` VARCHAR(12) NULL,
  ADD COLUMN `tags` JSON NULL,
  ADD COLUMN `breakdown` TEXT NULL,
  ADD COLUMN `saved_at` DATETIME(3) NULL;

CREATE TABLE IF NOT EXISTS `ci_products` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `competitor_id` INT NOT NULL,
  `handle` VARCHAR(191) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `product_type` VARCHAR(128) NULL,
  `vendor` VARCHAR(128) NULL,
  `image` VARCHAR(500) NULL,
  `tags` JSON NULL,
  `price` DECIMAL(14,2) NULL,
  `max_price` DECIMAL(14,2) NULL,
  `compare_at` DECIMAL(14,2) NULL,
  `variants` INT NOT NULL DEFAULT 0,
  `available_variants` INT NOT NULL DEFAULT 0,
  `inventory` INT NULL,
  `shop_created_at` DATETIME(3) NULL,
  `shop_updated_at` DATETIME(3) NULL,
  `first_seen` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_seen` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `removed_at` DATETIME(3) NULL,
  `momentum` VARCHAR(12) NOT NULL DEFAULT 'unknown',
  `bumps_7d` INT NOT NULL DEFAULT 0,
  `est_low_7d` INT NOT NULL DEFAULT 0,
  `est_high_7d` INT NOT NULL DEFAULT 0,
  `est_basis` VARCHAR(10) NOT NULL DEFAULT 'activity',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `ci_products_handle_key`(`company_id`, `competitor_id`, `handle`),
  INDEX `ci_products_competitor_idx`(`company_id`, `competitor_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS `ci_product_points` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `product_id` INT NOT NULL,
  `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `price` DECIMAL(14,2) NULL,
  `compare_at` DECIMAL(14,2) NULL,
  `available_variants` INT NOT NULL DEFAULT 0,
  `inventory` INT NULL,
  `bumped` BOOLEAN NOT NULL DEFAULT false,
  INDEX `ci_product_points_product_idx`(`product_id`, `at`),
  INDEX `ci_product_points_company_idx`(`company_id`, `at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS `ci_events` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `competitor_id` INT NOT NULL,
  `kind` VARCHAR(24) NOT NULL,
  `product_id` INT NULL,
  `ad_id` INT NULL,
  `title` VARCHAR(255) NOT NULL,
  `data` JSON NULL,
  `alert` BOOLEAN NOT NULL DEFAULT false,
  `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `ci_events_company_at_idx`(`company_id`, `at`),
  INDEX `ci_events_competitor_idx`(`company_id`, `competitor_id`, `at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS `ci_daily` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `competitor_id` INT NOT NULL,
  `day` VARCHAR(10) NOT NULL,
  `store` JSON NULL,
  `offers` JSON NULL,
  `tech` JSON NULL,
  `social` JSON NULL,
  `ads` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `ci_daily_day_key`(`company_id`, `competitor_id`, `day`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS `ci_suggestions` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `key` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `fb_page` VARCHAR(64) NULL,
  `website` VARCHAR(255) NULL,
  `reason` VARCHAR(255) NOT NULL,
  `sample` JSON NULL,
  `score` INT NOT NULL DEFAULT 0,
  `status` VARCHAR(10) NOT NULL DEFAULT 'new',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `ci_suggestions_key`(`company_id`, `key`),
  INDEX `ci_suggestions_status_idx`(`company_id`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;
