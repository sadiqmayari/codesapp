-- Marketing plan, stage 2: monthly scorecard and learnings.
ALTER TABLE `companies` ADD COLUMN `marketing_plan_settings` JSON NULL;

ALTER TABLE `content_items` ADD COLUMN `brand_id` INTEGER NULL, ADD COLUMN `first_approved_at` DATETIME(3) NULL;
CREATE INDEX `content_items_company_id_first_approved_at_idx` ON `content_items`(`company_id`, `first_approved_at`);
-- The first approval ever logged; older items without a log use their review date.
UPDATE `content_items` ci
  JOIN (SELECT content_item_id, MIN(created_at) at FROM `content_events` WHERE `type` = 'approved' GROUP BY content_item_id) e ON e.content_item_id = ci.id
   SET ci.first_approved_at = e.at, ci.updated_at = ci.updated_at;
UPDATE `content_items` SET `first_approved_at` = COALESCE(`reviewed_at`, `published_at`), `updated_at` = `updated_at`
 WHERE `first_approved_at` IS NULL AND `status` IN ('approved', 'published');

-- A result typed by a person (organic reach, or in place of an automatic number).
CREATE TABLE `kpi_results` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `month` VARCHAR(7) NOT NULL,
  `brand_id` INTEGER NOT NULL DEFAULT 0,
  `line` VARCHAR(12) NOT NULL,
  `value` DECIMAL(18, 2) NOT NULL,
  `note` VARCHAR(255) NULL,
  `user_id` INTEGER NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `kpi_results_company_id_month_brand_id_line_key`(`company_id`, `month`, `brand_id`, `line`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `kpi_learnings` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `month` VARCHAR(7) NOT NULL,
  `user_id` INTEGER NOT NULL,
  `learned` TEXT NOT NULL,
  `applied` TEXT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `kpi_learnings_company_id_month_idx`(`company_id`, `month`),
  PRIMARY KEY (`id`)
);

-- A finished month's numbers, frozen on the 5th of the next month.
CREATE TABLE `kpi_month_locks` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `month` VARCHAR(7) NOT NULL,
  `snapshot` JSON NOT NULL,
  `locked_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reopened_at` DATETIME(3) NULL,
  `reopened_by` INTEGER NULL,
  UNIQUE INDEX `kpi_month_locks_company_id_month_key`(`company_id`, `month`),
  PRIMARY KEY (`id`)
);
