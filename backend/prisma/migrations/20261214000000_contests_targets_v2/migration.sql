-- Contests & targets v2 (Dec-2026). Additive; old contests keep working
-- (audience 'sales', mode 'ranked'), old targets stay personal (user_id set).
ALTER TABLE `agent_contests`
  ADD COLUMN IF NOT EXISTS `audience` VARCHAR(8) NOT NULL DEFAULT 'sales',
  ADD COLUMN IF NOT EXISTS `user_ids` JSON NULL,
  ADD COLUMN IF NOT EXISTS `mode` VARCHAR(12) NOT NULL DEFAULT 'ranked',
  ADD COLUMN IF NOT EXISTS `prizes` JSON NULL,
  ADD COLUMN IF NOT EXISTS `min_value` DECIMAL(14,2) NULL;

-- Role targets: user_id NULL + role set = applies to everyone in that role.
ALTER TABLE `agent_targets`
  MODIFY `user_id` BIGINT NULL,
  ADD COLUMN IF NOT EXISTS `role` VARCHAR(32) NULL,
  DROP INDEX IF EXISTS `uq_target`,
  ADD UNIQUE KEY IF NOT EXISTS `uq_target_v2` (`company_id`, `user_id`, `role`, `metric`, `period_type`);

-- One alert per person x target x period (hit / behind pace).
CREATE TABLE IF NOT EXISTS `agent_target_hits` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `target_id` INTEGER NOT NULL,
  `user_id` INTEGER NOT NULL,
  `period_key` VARCHAR(16) NOT NULL,
  `kind` VARCHAR(8) NOT NULL,
  `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `agent_target_hits_uq` (`company_id`, `target_id`, `user_id`, `period_key`, `kind`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
