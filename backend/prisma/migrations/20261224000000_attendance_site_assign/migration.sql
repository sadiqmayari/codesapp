-- Per-member office locations for GPS check-in. NULL = every office location.
ALTER TABLE `users` ADD COLUMN `attendance_site_ids` JSON NULL;
