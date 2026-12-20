-- Free entry point window (Click-to-WhatsApp) + per-message Meta pricing.
ALTER TABLE `conversations` ADD COLUMN `free_entry_until` DATETIME(3) NULL;
ALTER TABLE `messages` ADD COLUMN `pricing_type` VARCHAR(32) NULL,
  ADD COLUMN `pricing_category` VARCHAR(32) NULL;
