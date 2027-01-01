-- Marketing plan, stage 3: campaigns, occasions and what belongs to a campaign.
CREATE TABLE `marketing_events` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `brand_id` INTEGER NOT NULL DEFAULT 0,
  `kind` VARCHAR(10) NOT NULL DEFAULT 'campaign',
  `type` VARCHAR(10) NOT NULL DEFAULT 'campaign',
  `title` VARCHAR(160) NOT NULL,
  `starts_on` DATE NOT NULL,
  `ends_on` DATE NOT NULL,
  `dates_open` BOOLEAN NOT NULL DEFAULT false,
  `quiet` BOOLEAN NOT NULL DEFAULT false,
  `offer` VARCHAR(255) NULL,
  `brief` TEXT NULL,
  `uplift` DECIMAL(5, 2) NULL,
  `product_keys` JSON NULL,
  `template_key` VARCHAR(60) NULL,
  `hidden` BOOLEAN NOT NULL DEFAULT false,
  `created_by` INTEGER NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `marketing_events_company_id_template_key_key`(`company_id`, `template_key`),
  INDEX `marketing_events_company_id_starts_on_idx`(`company_id`, `starts_on`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `marketing_event_links` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `event_id` INTEGER NOT NULL,
  `kind` VARCHAR(12) NOT NULL,
  `ref` VARCHAR(64) NOT NULL,
  `name` VARCHAR(255) NULL,
  `created_by` INTEGER NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `marketing_event_links_event_id_kind_ref_key`(`event_id`, `kind`, `ref`),
  INDEX `marketing_event_links_company_id_kind_ref_idx`(`company_id`, `kind`, `ref`),
  PRIMARY KEY (`id`),
  CONSTRAINT `marketing_event_links_event_id_fkey` FOREIGN KEY (`event_id`) REFERENCES `marketing_events`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE `marketing_month_notes` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `month` VARCHAR(7) NOT NULL,
  `note` TEXT NOT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `marketing_month_notes_company_id_month_key`(`company_id`, `month`),
  PRIMARY KEY (`id`)
);
