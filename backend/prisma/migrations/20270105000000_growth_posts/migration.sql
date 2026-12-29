-- Growth > Posts: the tenant's own Instagram posts, matched to the ads that use them.
CREATE TABLE `growth_posts` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `account_id` INT NOT NULL,
  `page_id` VARCHAR(64) NOT NULL,
  `ig_user_id` VARCHAR(64) NOT NULL,
  `ig_username` VARCHAR(128) NULL,
  `external_id` VARCHAR(64) NOT NULL,
  `kind` VARCHAR(12) NOT NULL,
  `caption` TEXT NULL,
  `permalink` VARCHAR(500) NULL,
  `thumb_url` TEXT NULL,
  `posted_at` DATETIME(3) NOT NULL,
  `likes` INT NULL,
  `comments` INT NULL,
  `saves` INT NULL,
  `shares` INT NULL,
  `reach` INT NULL,
  `boostable` BOOLEAN NULL,
  `skipped_at` DATETIME(3) NULL,
  `synced_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `growth_posts_company_id_account_id_external_id_key` (`company_id`, `account_id`, `external_id`),
  INDEX `growth_posts_account_id_posted_at_idx` (`account_id`, `posted_at`)
);
ALTER TABLE `ad_accounts` ADD COLUMN `posts_synced_at` DATETIME(3) NULL, ADD COLUMN `posts_error` VARCHAR(500) NULL;
ALTER TABLE `ad_entities` ADD COLUMN `ig_media_id` VARCHAR(64) NULL, ADD COLUMN `review_note` VARCHAR(500) NULL;
