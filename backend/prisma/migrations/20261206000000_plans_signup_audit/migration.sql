-- Plans + signup audit (Nov-2026). Additive only.
-- Plans: default signup plan, broadcasts flag (replaces plan-name match),
-- archive (instead of delete), bundled modules.
ALTER TABLE `subscriptions` ADD COLUMN `is_default` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `subscriptions` ADD COLUMN `broadcasts_enabled` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `subscriptions` ADD COLUMN `archived_at` DATETIME(3) NULL;
ALTER TABLE `subscriptions` ADD COLUMN `modules` JSON NULL;

-- Keep today's broadcast access exactly: it was granted by plan NAME.
UPDATE `subscriptions` SET `broadcasts_enabled` = true
 WHERE LOWER(`plan_name`) IN ('growth', 'pro', 'enterprise');

-- The plan signup used to look up by name ('starter') becomes the default.
UPDATE `subscriptions` s
  JOIN (SELECT MIN(`id`) id FROM `subscriptions` WHERE `plan_name` = 'starter') d ON d.id = s.id
   SET s.`is_default` = true;

-- Users: real email-verified stamp (was inferred from totp_secret).
ALTER TABLE `users` ADD COLUMN `email_verified_at` DATETIME(3) NULL;
UPDATE `users` SET `email_verified_at` = `created_at`
 WHERE `status` <> 'pending' OR `totp_secret` IS NULL OR `totp_secret` LIKE 'reset:%';

-- Companies: what the signup came with (requested plan, UTM, referrer).
ALTER TABLE `companies` ADD COLUMN `signup_meta` JSON NULL;
