-- Sales autopilot (super-admin, Dec-2026). New tables only.
CREATE TABLE `sales_leads` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `host` VARCHAR(191) NOT NULL,
  `url` VARCHAR(500) NOT NULL,
  `name` VARCHAR(191) NULL,
  `platform` VARCHAR(16) NULL,
  `product_count` INTEGER NULL,
  `emails` JSON NOT NULL,
  `whatsapp` JSON NOT NULL,
  `instagram` VARCHAR(64) NULL,
  `couriers` JSON NOT NULL,
  `cod` BOOLEAN NOT NULL DEFAULT false,
  `score` INTEGER NOT NULL DEFAULT 0,
  `reasons` JSON NOT NULL,
  `stage` VARCHAR(16) NOT NULL DEFAULT 'new',
  `source_query` VARCHAR(191) NULL,
  `error` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `contact_id` INTEGER NULL,
  `first_sent_at` DATETIME(3) NULL,
  `last_sent_at` DATETIME(3) NULL,
  `followup_step` INTEGER NOT NULL DEFAULT 0,
  `checked_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `sales_leads_host_key`(`host`),
  INDEX `sales_leads_stage_score_idx`(`stage`, `score`),
  INDEX `sales_leads_created_at_idx`(`created_at`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `sales_messages` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `lead_id` INTEGER NOT NULL,
  `channel` VARCHAR(16) NOT NULL,
  `step` INTEGER NOT NULL DEFAULT 0,
  `to_address` VARCHAR(191) NOT NULL,
  `subject` VARCHAR(191) NULL,
  `body` TEXT NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'draft',
  `approved_at` DATETIME(3) NULL,
  `sent_at` DATETIME(3) NULL,
  `error` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `sales_messages_status_channel_idx`(`status`, `channel`),
  INDEX `sales_messages_lead_id_step_idx`(`lead_id`, `step`),
  PRIMARY KEY (`id`),
  CONSTRAINT `sales_messages_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `sales_leads`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE `sales_suppressions` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `address` VARCHAR(191) NOT NULL,
  `reason` VARCHAR(32) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `sales_suppressions_address_key`(`address`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `sales_config` (
  `id` INTEGER NOT NULL,
  `data` JSON NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
);
