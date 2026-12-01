-- Performance hub (Dec-2026): one ledger for every per-agent number, contests
-- frozen at their end, coaching notes, weekly AI insights, achievements and a
-- nightly snapshot (rank movement, XP = sum of daily points, streaks).
-- Additive only. The three gamification tables used to exist only via a raw
-- script (scripts/gamification-tables.sql); IF NOT EXISTS makes them part of
-- every environment without touching prod's existing rows.

CREATE TABLE IF NOT EXISTS `gamification_settings` (
  `company_id` BIGINT NOT NULL PRIMARY KEY,
  `config` JSON NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS `agent_contests` (
  `id` BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `company_id` BIGINT NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `description` VARCHAR(500) NULL,
  `metric` VARCHAR(24) NOT NULL,
  `target_value` DECIMAL(14,2) NULL,
  `prize` VARCHAR(300) NULL,
  `starts_at` DATETIME NOT NULL,
  `ends_at` DATETIME NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'scheduled',
  `created_by_user_id` BIGINT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_contests_company_end` (`company_id`, `ends_at`)
);

CREATE TABLE IF NOT EXISTS `agent_targets` (
  `id` BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `company_id` BIGINT NOT NULL,
  `user_id` BIGINT NOT NULL,
  `metric` VARCHAR(24) NOT NULL,
  `target_value` DECIMAL(14,2) NOT NULL,
  `period_type` VARCHAR(12) NOT NULL,
  `active` TINYINT NOT NULL DEFAULT 1,
  `created_by_user_id` BIGINT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_target` (`company_id`, `user_id`, `metric`, `period_type`)
);

CREATE TABLE `agent_contest_results` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `contest_id` INTEGER NOT NULL,
  `standings` JSON NOT NULL,
  `config` JSON NULL,
  `frozen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `agent_contest_results_contest_id_key` (`contest_id`),
  INDEX `agent_contest_results_company_id_idx` (`company_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `performance_notes` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `user_id` INTEGER NOT NULL,
  `author_id` INTEGER NOT NULL,
  `body` TEXT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `performance_notes_company_id_user_id_idx` (`company_id`, `user_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `performance_insights` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `user_id` INTEGER NOT NULL DEFAULT 0,
  `week` VARCHAR(10) NOT NULL,
  `data` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `performance_insights_company_id_user_id_week_key` (`company_id`, `user_id`, `week`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `agent_achievements` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `user_id` INTEGER NOT NULL,
  `key` VARCHAR(40) NOT NULL,
  `unlocked_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `agent_achievements_company_id_user_id_key_key` (`company_id`, `user_id`, `key`),
  INDEX `agent_achievements_company_id_unlocked_at_idx` (`company_id`, `unlocked_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `performance_daily_snapshots` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `user_id` INTEGER NOT NULL,
  `day` DATE NOT NULL,
  `board` VARCHAR(8) NOT NULL,
  `day_points` INTEGER NOT NULL DEFAULT 0,
  `month_points` INTEGER NOT NULL DEFAULT 0,
  `rank` INTEGER NOT NULL DEFAULT 0,
  `active` BOOLEAN NOT NULL DEFAULT false,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `perf_daily_snap_co_user_day_board_key` (`company_id`, `user_id`, `day`, `board`),
  INDEX `perf_daily_snap_co_day_idx` (`company_id`, `day`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
