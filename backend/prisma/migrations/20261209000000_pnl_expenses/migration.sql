-- Profit & loss + expenses (Dec-2026). Additive only.
ALTER TABLE `companies` ADD COLUMN `pnl_settings` JSON NULL;

CREATE TABLE `expense_categories` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `group` VARCHAR(16) NOT NULL DEFAULT 'operating',
  `is_system` BOOLEAN NOT NULL DEFAULT false,
  `archived_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `expense_categories_company_id_name_key`(`company_id`, `name`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `expenses` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `category_id` INTEGER NOT NULL,
  `store_id` INTEGER NOT NULL DEFAULT 0,
  `amount` DECIMAL(14, 2) NOT NULL,
  `currency` VARCHAR(8) NULL,
  `incurred_on` DATE NOT NULL,
  `paid_on` DATE NULL,
  `vendor` VARCHAR(120) NULL,
  `note` VARCHAR(500) NULL,
  `receipt_url` VARCHAR(500) NULL,
  `recurring_id` INTEGER NULL,
  `created_by_user_id` INTEGER NULL,
  `deleted_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `expenses_recurring_id_incurred_on_key`(`recurring_id`, `incurred_on`),
  INDEX `expenses_company_id_incurred_on_idx`(`company_id`, `incurred_on`),
  INDEX `expenses_company_id_paid_on_idx`(`company_id`, `paid_on`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `recurring_expenses` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `category_id` INTEGER NOT NULL,
  `store_id` INTEGER NOT NULL DEFAULT 0,
  `amount` DECIMAL(14, 2) NOT NULL,
  `vendor` VARCHAR(120) NULL,
  `note` VARCHAR(500) NULL,
  `day_of_month` INTEGER NOT NULL DEFAULT 1,
  `starts_on` DATE NOT NULL,
  `ends_on` DATE NULL,
  `auto_paid` BOOLEAN NOT NULL DEFAULT false,
  `last_generated_month` VARCHAR(7) NULL,
  `active` BOOLEAN NOT NULL DEFAULT true,
  `created_by_user_id` INTEGER NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `recurring_expenses_company_id_active_idx`(`company_id`, `active`),
  PRIMARY KEY (`id`)
);
