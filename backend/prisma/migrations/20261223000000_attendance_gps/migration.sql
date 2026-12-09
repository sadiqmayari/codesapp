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
