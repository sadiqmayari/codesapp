-- Creative studio (super-admin multichannel posting, Dec-2026). New tables only.
CREATE TABLE `studio_accounts` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `channel` VARCHAR(24) NOT NULL,
  `external_id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NULL,
  `avatar_url` VARCHAR(500) NULL,
  `access_token_encrypted` TEXT NOT NULL,
  `refresh_token_encrypted` TEXT NULL,
  `expires_at` DATETIME(3) NULL,
  `refresh_expires_at` DATETIME(3) NULL,
  `scopes` VARCHAR(500) NULL,
  `mode` VARCHAR(16) NULL,
  `enabled` BOOLEAN NOT NULL DEFAULT true,
  `last_error` VARCHAR(500) NULL,
  `warned_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `studio_accounts_channel_key`(`channel`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `studio_config` (
  `id` INTEGER NOT NULL,
  `data` JSON NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
);

CREATE TABLE `studio_sayings` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `text` TEXT NOT NULL,
  `tags` JSON NULL,
  `used_count` INTEGER NOT NULL DEFAULT 0,
  `last_used_at` DATETIME(3) NULL,
  `archived` BOOLEAN NOT NULL DEFAULT false,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `studio_sayings_archived_last_used_at_idx`(`archived`, `last_used_at`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `studio_topics` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `topic` VARCHAR(500) NOT NULL,
  `notes` TEXT NULL,
  `kind` VARCHAR(16) NULL,
  `used_at` DATETIME(3) NULL,
  `archived` BOOLEAN NOT NULL DEFAULT false,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `studio_topics_archived_used_at_idx`(`archived`, `used_at`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `studio_posts` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `kind` VARCHAR(16) NOT NULL,
  `topic` VARCHAR(500) NULL,
  `hook` VARCHAR(300) NULL,
  `saying_id` INTEGER NULL,
  `topic_id` INTEGER NULL,
  `facts` JSON NULL,
  `links` JSON NULL,
  `image_mode` VARCHAR(16) NOT NULL DEFAULT 'auto',
  `status` VARCHAR(16) NOT NULL DEFAULT 'draft',
  `scheduled_for` DATETIME(3) NULL,
  `approved_at` DATETIME(3) NULL,
  `published_at` DATETIME(3) NULL,
  `version` INTEGER NOT NULL DEFAULT 1,
  `cost_micros` INTEGER NOT NULL DEFAULT 0,
  `created_by` VARCHAR(8) NOT NULL DEFAULT 'auto',
  `error` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `studio_posts_status_scheduled_for_idx`(`status`, `scheduled_for`),
  INDEX `studio_posts_created_at_idx`(`created_at`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `studio_variants` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `post_id` INTEGER NOT NULL,
  `channel` VARCHAR(24) NOT NULL,
  `text` TEXT NOT NULL,
  `title` VARCHAR(191) NULL,
  `image` JSON NULL,
  `enabled` BOOLEAN NOT NULL DEFAULT true,
  `status` VARCHAR(16) NOT NULL DEFAULT 'pending',
  `external_id` VARCHAR(191) NULL,
  `permalink` VARCHAR(500) NULL,
  `error` VARCHAR(500) NULL,
  `published_at` DATETIME(3) NULL,
  `stats` JSON NULL,
  `stats_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `studio_variants_post_id_channel_key`(`post_id`, `channel`),
  INDEX `studio_variants_status_published_at_idx`(`status`, `published_at`),
  PRIMARY KEY (`id`)
);

ALTER TABLE `studio_variants` ADD CONSTRAINT `studio_variants_post_id_fkey` FOREIGN KEY (`post_id`) REFERENCES `studio_posts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
