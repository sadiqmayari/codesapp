-- Agency partners: agencies bring clients, see only their own, earn commission.
CREATE TABLE `agencies` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(191) NOT NULL,
  `slug` VARCHAR(64) NOT NULL,
  `ref_code` VARCHAR(32) NOT NULL,
  `commission_pct` DECIMAL(5,2) NOT NULL DEFAULT 0,
  `status` VARCHAR(16) NOT NULL DEFAULT 'active',
  `contact_email` VARCHAR(191) NULL,
  `contact_phone` VARCHAR(32) NULL,
  `notes` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `agencies_slug_key`(`slug`),
  UNIQUE INDEX `agencies_ref_code_key`(`ref_code`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE `agency_users` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `agency_id` INT NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `password_hash` VARCHAR(191) NOT NULL,
  `role` VARCHAR(16) NOT NULL DEFAULT 'agency_member',
  `status` VARCHAR(16) NOT NULL DEFAULT 'active',
  `token_version` INT NOT NULL DEFAULT 0,
  `last_login_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `agency_users_email_key`(`email`),
  INDEX `agency_users_agency_id_idx`(`agency_id`),
  PRIMARY KEY (`id`),
  CONSTRAINT `agency_users_agency_id_fkey` FOREIGN KEY (`agency_id`) REFERENCES `agencies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE `agency_commissions` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `agency_id` INT NOT NULL,
  `company_id` INT NOT NULL,
  `invoice_id` INT NOT NULL,
  `invoice_number` VARCHAR(32) NULL,
  `invoice_amount` DECIMAL(12,2) NOT NULL,
  `currency` VARCHAR(8) NOT NULL DEFAULT 'PKR',
  `pct` DECIMAL(5,2) NOT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'earned',
  `paid_at` DATETIME(3) NULL,
  `payout_ref` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `agency_commissions_invoice_id_key`(`invoice_id`),
  INDEX `agency_commissions_agency_id_status_idx`(`agency_id`, `status`),
  INDEX `agency_commissions_company_id_idx`(`company_id`),
  PRIMARY KEY (`id`),
  CONSTRAINT `agency_commissions_agency_id_fkey` FOREIGN KEY (`agency_id`) REFERENCES `agencies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4;

ALTER TABLE `companies`
  ADD COLUMN `agency_id` INT NULL,
  ADD COLUMN `agency_linked_at` DATETIME(3) NULL,
  ADD COLUMN `agency_access_enabled` BOOLEAN NOT NULL DEFAULT true,
  ADD INDEX `companies_agency_id_idx`(`agency_id`),
  ADD CONSTRAINT `companies_agency_id_fkey` FOREIGN KEY (`agency_id`) REFERENCES `agencies`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
