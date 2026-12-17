-- PR verified applications: per-campaign country / limits, WhatsApp code proof.
ALTER TABLE `pr_campaigns`
  ADD COLUMN `allowed_countries` JSON NULL,
  ADD COLUMN `strict_location` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `min_followers` INT NULL,
  ADD COLUMN `max_submissions` INT NULL,
  ADD COLUMN `closes_at` DATETIME(3) NULL,
  ADD COLUMN `assign_user_id` INT NULL;

ALTER TABLE `pr_submissions`
  ADD COLUMN `verify_code` VARCHAR(12) NULL,
  ADD COLUMN `verified_at` DATETIME(3) NULL,
  ADD COLUMN `verified_phone` VARCHAR(40) NULL,
  ADD COLUMN `phone_country` VARCHAR(2) NULL,
  ADD COLUMN `ip_country` VARCHAR(2) NULL,
  ADD COLUMN `ip` VARCHAR(45) NULL,
  ADD COLUMN `flags` JSON NULL,
  ADD COLUMN `conversation_id` INT NULL;

CREATE UNIQUE INDEX `pr_submissions_verify_code_key` ON `pr_submissions`(`verify_code`);
CREATE INDEX `pr_submissions_campaign_id_verified_phone_idx` ON `pr_submissions`(`campaign_id`, `verified_phone`);
