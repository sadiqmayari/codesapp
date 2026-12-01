-- Roles & access v2: role templates + per-person extra/removed rights + custom roles.
ALTER TABLE `users`
  ADD COLUMN IF NOT EXISTS `role_template` VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS `custom_role_id` INT NULL,
  ADD COLUMN IF NOT EXISTS `permission_overrides` JSON NULL,
  ADD COLUMN IF NOT EXISTS `attendance_tracked` BOOLEAN NULL;

CREATE TABLE IF NOT EXISTS `custom_roles` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `name` VARCHAR(60) NOT NULL,
  `base_template` VARCHAR(40) NOT NULL,
  `permissions` JSON NULL,
  `settings` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `custom_roles_company_id_name_key` (`company_id`, `name`)
);

-- Keep today's access: a chat agent who booked / dispatched / received returns /
-- packed in the last 180 days keeps that right as a per-person extra (the
-- default "Chat sales agent" template no longer includes ops rights).
UPDATE `users` u SET u.`permission_overrides` = JSON_OBJECT('add', JSON_ARRAY())
WHERE u.`role` = 'agent' AND u.`permission_overrides` IS NULL AND EXISTS (
  SELECT 1 FROM `order_attributions` a WHERE a.`user_id` = u.`id` AND a.`company_id` = u.`company_id`
    AND a.`kind` IN ('booked','dispatched','returned_received','packed') AND a.`at` > NOW() - INTERVAL 180 DAY);

UPDATE `users` u SET u.`permission_overrides` = JSON_ARRAY_APPEND(u.`permission_overrides`, '$.add', 'orders.book')
WHERE u.`role` = 'agent' AND u.`permission_overrides` IS NOT NULL AND EXISTS (
  SELECT 1 FROM `order_attributions` a WHERE a.`user_id` = u.`id` AND a.`company_id` = u.`company_id` AND a.`kind` = 'booked' AND a.`at` > NOW() - INTERVAL 180 DAY);
UPDATE `users` u SET u.`permission_overrides` = JSON_ARRAY_APPEND(u.`permission_overrides`, '$.add', 'orders.dispatch')
WHERE u.`role` = 'agent' AND u.`permission_overrides` IS NOT NULL AND EXISTS (
  SELECT 1 FROM `order_attributions` a WHERE a.`user_id` = u.`id` AND a.`company_id` = u.`company_id` AND a.`kind` = 'dispatched' AND a.`at` > NOW() - INTERVAL 180 DAY);
UPDATE `users` u SET u.`permission_overrides` = JSON_ARRAY_APPEND(u.`permission_overrides`, '$.add', 'orders.returns')
WHERE u.`role` = 'agent' AND u.`permission_overrides` IS NOT NULL AND EXISTS (
  SELECT 1 FROM `order_attributions` a WHERE a.`user_id` = u.`id` AND a.`company_id` = u.`company_id` AND a.`kind` = 'returned_received' AND a.`at` > NOW() - INTERVAL 180 DAY);
UPDATE `users` u SET u.`permission_overrides` = JSON_ARRAY_APPEND(u.`permission_overrides`, '$.add', 'orders.pack')
WHERE u.`role` = 'agent' AND u.`permission_overrides` IS NOT NULL AND EXISTS (
  SELECT 1 FROM `order_attributions` a WHERE a.`user_id` = u.`id` AND a.`company_id` = u.`company_id` AND a.`kind` = 'packed' AND a.`at` > NOW() - INTERVAL 180 DAY);
