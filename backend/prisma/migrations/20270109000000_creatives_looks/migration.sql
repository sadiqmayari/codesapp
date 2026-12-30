-- Picture fingerprints: links ads uploaded in Ads Manager to the posts they copy.
ALTER TABLE `ad_entities` ADD COLUMN `look` VARCHAR(16) NULL;
ALTER TABLE `growth_posts` ADD COLUMN `look` VARCHAR(16) NULL;
