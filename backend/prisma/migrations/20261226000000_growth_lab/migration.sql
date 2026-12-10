-- Growth Lab: the tenant AI marketing team (plan, create, test, scale, remember).
-- Every table is tenant-scoped by company_id. JSON columns are read only through
-- the pure resolvers in modules/growth-lab/*.ts.

ALTER TABLE `companies` ADD COLUMN `gl_gen_cap_cents` INT NULL;

-- One row per company: brand kit, team settings, launch + sprint + wallet state.
CREATE TABLE `gl_profiles` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `brand` JSON NULL,
  `settings` JSON NULL,
  `launch` JSON NULL,
  `sprint` JSON NULL,
  `wallet` JSON NULL,
  `last_run_at` DATETIME(3) NULL,
  `last_plan_week` VARCHAR(10) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `gl_profiles_company_id_key`(`company_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- Weekly facts computed by code. The AI may only quote these.
CREATE TABLE `gl_snapshots` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `week` VARCHAR(10) NOT NULL,
  `facts` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `gl_snapshots_company_week_key`(`company_id`, `week`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- The Strategist's weekly plan.
CREATE TABLE `gl_plans` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `week` VARCHAR(10) NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'proposed',
  `summary` TEXT NULL,
  `goals` JSON NULL,
  `source` VARCHAR(8) NOT NULL DEFAULT 'ai',
  `approved_by_user_id` INT NULL,
  `approved_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `gl_plans_company_week_key`(`company_id`, `week`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE `gl_tasks` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `plan_id` INT NOT NULL,
  `role` VARCHAR(16) NOT NULL,
  `kind` VARCHAR(32) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `brief` JSON NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'todo',
  `action_id` INT NULL,
  `error` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `gl_tasks_company_status_idx`(`company_id`, `status`),
  INDEX `gl_tasks_plan_idx`(`plan_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- Everything the team proposed or did. fingerprint = memory key for repeats.
CREATE TABLE `gl_actions` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `task_id` INT NULL,
  `role` VARCHAR(16) NOT NULL,
  `kind` VARCHAR(32) NOT NULL,
  `fingerprint` VARCHAR(191) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `payload` JSON NULL,
  `checks` JSON NULL,
  `facts_used` JSON NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'proposed',
  `autonomy` VARCHAR(8) NOT NULL DEFAULT 'approve',
  `ask_reason` VARCHAR(255) NULL,
  `links` JSON NULL,
  `outcome` JSON NULL,
  `measured_at` DATETIME(3) NULL,
  `error` VARCHAR(500) NULL,
  `decided_by_user_id` INT NULL,
  `decided_at` DATETIME(3) NULL,
  `executed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `gl_actions_company_status_idx`(`company_id`, `status`),
  INDEX `gl_actions_company_kind_created_idx`(`company_id`, `kind`, `created_at`),
  INDEX `gl_actions_company_fingerprint_idx`(`company_id`, `fingerprint`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- Lessons, the winning creative recipe and the owner's "never do" rules.
CREATE TABLE `gl_learnings` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `kind` VARCHAR(16) NOT NULL DEFAULT 'lesson',
  `text` VARCHAR(500) NOT NULL,
  `evidence` JSON NULL,
  `confidence` INT NOT NULL DEFAULT 50,
  `pinned` BOOLEAN NOT NULL DEFAULT false,
  `source` VARCHAR(8) NOT NULL DEFAULT 'ai',
  `expires_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `gl_learnings_company_kind_idx`(`company_id`, `kind`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- Generated creatives (images, videos, voice-overs).
CREATE TABLE `gl_assets` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `action_id` INT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `concept` VARCHAR(191) NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'queued',
  `spec` JSON NULL,
  `steps` JSON NULL,
  `outputs` JSON NULL,
  `qa` JSON NULL,
  `cost_micros` BIGINT NOT NULL DEFAULT 0,
  `error` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `gl_assets_company_status_idx`(`company_id`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- Generation + competitor-data usage, resold on the invoice.
CREATE TABLE `gl_gen_usage` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `period` VARCHAR(7) NOT NULL,
  `provider` VARCHAR(16) NOT NULL,
  `kind` VARCHAR(32) NOT NULL,
  `units` DECIMAL(12,3) NOT NULL DEFAULT 0,
  `cost_micros` BIGINT NOT NULL DEFAULT 0,
  `asset_id` INT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `gl_gen_usage_company_created_idx`(`company_id`, `created_at`),
  INDEX `gl_gen_usage_company_period_idx`(`company_id`, `period`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- Creative lab: tags + scores for own ads and competitor ads.
CREATE TABLE `gl_creative_analysis` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `source` VARCHAR(12) NOT NULL,
  `ref_id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(255) NULL,
  `thumb` TEXT NULL,
  `metrics` JSON NULL,
  `tags` JSON NULL,
  `score` DOUBLE NULL,
  `verdict` VARCHAR(16) NULL,
  `analyzed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `gl_creative_analysis_ref_key`(`company_id`, `source`, `ref_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE `gl_competitors` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `fb_page` VARCHAR(255) NULL,
  `ig_handle` VARCHAR(64) NULL,
  `tiktok_handle` VARCHAR(64) NULL,
  `website` VARCHAR(255) NULL,
  `shopify_domain` VARCHAR(191) NULL,
  `notes` VARCHAR(500) NULL,
  `active` BOOLEAN NOT NULL DEFAULT true,
  `last_checked_at` DATETIME(3) NULL,
  `last_error` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `gl_competitors_company_idx`(`company_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE `gl_competitor_ads` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `competitor_id` INT NOT NULL,
  `provider_ad_id` VARCHAR(191) NOT NULL,
  `platform` VARCHAR(16) NOT NULL DEFAULT 'meta',
  `body` TEXT NULL,
  `title` VARCHAR(255) NULL,
  `cta` VARCHAR(64) NULL,
  `link` VARCHAR(500) NULL,
  `media` JSON NULL,
  `started_at` DATETIME(3) NULL,
  `first_seen` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_seen` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `active` BOOLEAN NOT NULL DEFAULT true,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `gl_competitor_ads_ref_key`(`company_id`, `provider_ad_id`),
  INDEX `gl_competitor_ads_competitor_idx`(`company_id`, `competitor_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE `gl_competitor_snapshots` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `competitor_id` INT NOT NULL,
  `day` VARCHAR(10) NOT NULL,
  `products` JSON NULL,
  `stats` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `gl_competitor_snapshots_day_key`(`company_id`, `competitor_id`, `day`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- Budget autopilot ledger.
CREATE TABLE `gl_wallet_entries` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL DEFAULT 0,
  `note` VARCHAR(500) NULL,
  `data` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `gl_wallet_entries_company_created_idx`(`company_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;
