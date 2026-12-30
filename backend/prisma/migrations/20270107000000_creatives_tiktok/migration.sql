-- Growth > Creatives library: TikTok posts, videos sent to TikTok, and TikTok's review state of an ad.
ALTER TABLE `growth_posts`
  ADD COLUMN `identity_type` VARCHAR(16) NULL,
  ADD COLUMN `identity_bc_id` VARCHAR(64) NULL,
  ADD COLUMN `sent_videos` JSON NULL;
ALTER TABLE `ad_entities` ADD COLUMN `ad_state` VARCHAR(12) NULL;
