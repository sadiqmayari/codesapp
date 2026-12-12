-- Connect with Facebook (platform Meta app / Embedded Signup)
ALTER TABLE `companies` ADD COLUMN `meta_connect` JSON NULL;
ALTER TABLE `meta_pages` ADD COLUMN `via_platform` BOOLEAN NOT NULL DEFAULT false;
