-- Motion system (Dec-2026): workspace default for UI animations.
-- NULL = full. Values: 'full' | 'reduced' | 'off'. Each person can still
-- override it on their device (localStorage ca_motion).
ALTER TABLE `companies` ADD COLUMN `motion_default` VARCHAR(8) NULL;
