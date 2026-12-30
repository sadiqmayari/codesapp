-- A person said this post is not the same video as the ones it was grouped with.
ALTER TABLE `growth_posts` ADD COLUMN `alone` BOOLEAN NOT NULL DEFAULT false;
