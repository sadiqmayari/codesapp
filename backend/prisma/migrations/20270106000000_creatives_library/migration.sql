-- Growth > Creatives library: Facebook posts beside Instagram ones, and the
-- tenant's own category / product type on each post.
ALTER TABLE `growth_posts`
  ADD COLUMN `source` VARCHAR(12) NOT NULL DEFAULT 'instagram',
  ADD COLUMN `ig_eligible` BOOLEAN NULL,
  ADD COLUMN `category` VARCHAR(24) NULL,
  ADD COLUMN `product_type` VARCHAR(24) NULL;
ALTER TABLE `companies` ADD COLUMN `creative_lists` JSON NULL;
