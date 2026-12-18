-- Growth rules: plain-language rules checked on a schedule (alerts + suggested ad changes).
CREATE TABLE IF NOT EXISTS `growth_rules` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `text` TEXT NOT NULL,
  `summary` VARCHAR(500) NULL,
  `spec` JSON NOT NULL,
  `store_id` INT NULL,
  `check_every_min` INT NOT NULL DEFAULT 240,
  `cooldown_hours` INT NOT NULL DEFAULT 24,
  `notify_email` BOOLEAN NOT NULL DEFAULT false,
  `enabled` BOOLEAN NOT NULL DEFAULT true,
  `last_checked_at` DATETIME(3) NULL,
  `last_fired_at` DATETIME(3) NULL,
  `last_match_key` VARCHAR(64) NULL,
  `last_matched` INT NULL,
  `last_error` VARCHAR(500) NULL,
  `created_by` INT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `growth_rules_company_id_idx`(`company_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS `growth_rule_events` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `rule_id` INT NOT NULL,
  `fired_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `matched` INT NOT NULL DEFAULT 0,
  `result` JSON NOT NULL,
  `proposal` JSON NULL,
  `status` VARCHAR(12) NOT NULL DEFAULT 'open',
  `handled_by` INT NULL,
  `handled_at` DATETIME(3) NULL,
  INDEX `growth_rule_events_company_id_fired_at_idx`(`company_id`, `fired_at`),
  INDEX `growth_rule_events_rule_id_idx`(`rule_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;
