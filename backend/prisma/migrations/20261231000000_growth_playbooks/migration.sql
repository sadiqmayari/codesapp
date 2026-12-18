-- Growth playbooks: saved routines of report/rule steps (one report + one combined suggested change per run).
CREATE TABLE IF NOT EXISTS `growth_playbooks` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `text` TEXT NOT NULL,
  `steps` JSON NOT NULL,
  `schedule` JSON NOT NULL,
  `store_id` INT NULL,
  `notify_email` BOOLEAN NOT NULL DEFAULT false,
  `enabled` BOOLEAN NOT NULL DEFAULT true,
  `template_key` VARCHAR(40) NULL,
  `last_run_at` DATETIME(3) NULL,
  `last_error` VARCHAR(500) NULL,
  `created_by` INT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `growth_playbooks_company_id_idx`(`company_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS `growth_playbook_runs` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `playbook_id` INT NOT NULL,
  `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `finished_at` DATETIME(3) NULL,
  `trigger` VARCHAR(12) NOT NULL DEFAULT 'schedule',
  `summary` TEXT NULL,
  `steps` JSON NOT NULL,
  `proposal` JSON NULL,
  `status` VARCHAR(12) NOT NULL DEFAULT 'open',
  `handled_by` INT NULL,
  `handled_at` DATETIME(3) NULL,
  INDEX `growth_playbook_runs_company_id_started_at_idx`(`company_id`, `started_at`),
  INDEX `growth_playbook_runs_playbook_id_idx`(`playbook_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;
