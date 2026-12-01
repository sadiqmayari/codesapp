-- AdSense on public tracking pages: per-tenant switch. NULL = ads on (platform default), false = off.
ALTER TABLE `companies` ADD COLUMN `tracking_ads_enabled` BOOLEAN NULL;
