-- Sending API: a tenant's own system sends WhatsApp templates through CodesApp.
CREATE TABLE IF NOT EXISTS `api_keys` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `secret_encrypted` TEXT NOT NULL,
  `whatsapp_number_id` INT NULL,
  `template_ids` JSON NOT NULL,
  `countries` JSON NULL,
  `enabled` BOOLEAN NOT NULL DEFAULT TRUE,
  `last_used_at` DATETIME(3) NULL,
  `created_by_user_id` INT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `api_keys_company_id_idx`(`company_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS `api_sends` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `api_key_id` INT NOT NULL,
  `phone_masked` VARCHAR(20) NOT NULL,
  `template_name` VARCHAR(190) NOT NULL,
  `is_code` BOOLEAN NOT NULL DEFAULT FALSE,
  `is_test` BOOLEAN NOT NULL DEFAULT FALSE,
  `meta_message_id` VARCHAR(190) NULL,
  `status` VARCHAR(16) NOT NULL,
  `error` VARCHAR(300) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `api_sends_company_id_id_idx`(`company_id`, `id`),
  INDEX `api_sends_meta_message_id_idx`(`meta_message_id`),
  INDEX `api_sends_created_at_idx`(`created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;
