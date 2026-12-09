-- Attendance GPS check-in: office sites (geofences) per company, a per-member
-- "must be at office location" switch, and where each check-in happened.
ALTER TABLE `companies` ADD COLUMN `attendance_office_sites` JSON NULL;

ALTER TABLE `users` ADD COLUMN `attendance_require_location` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `attendance_records`
  ADD COLUMN `check_in_lat` DECIMAL(9, 6) NULL,
  ADD COLUMN `check_in_lng` DECIMAL(9, 6) NULL,
  ADD COLUMN `check_in_accuracy_m` INT NULL,
  ADD COLUMN `check_in_distance_m` INT NULL,
  ADD COLUMN `check_in_site` VARCHAR(40) NULL,
  ADD COLUMN `check_in_via` VARCHAR(8) NULL,
  ADD COLUMN `check_in_address` VARCHAR(255) NULL,
  ADD COLUMN `check_in_plus_code` VARCHAR(16) NULL;

-- Refused check-ins (outside the office / no location / weak GPS), kept so
-- admins can see who tried from where.
CREATE TABLE `attendance_checkin_attempts` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `user_id` INT NOT NULL,
  `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `code` VARCHAR(24) NOT NULL,
  `message` VARCHAR(255) NULL,
  `ip` VARCHAR(64) NULL,
  `lat` DECIMAL(9, 6) NULL,
  `lng` DECIMAL(9, 6) NULL,
  `accuracy_m` INT NULL,
  `distance_m` INT NULL,
  `site` VARCHAR(40) NULL,
  `address` VARCHAR(255) NULL,
  `plus_code` VARCHAR(16) NULL,
  INDEX `attendance_checkin_attempts_company_at_idx`(`company_id`, `at`),
  INDEX `attendance_checkin_attempts_user_at_idx`(`company_id`, `user_id`, `at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;
