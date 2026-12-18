-- OAuth 2.1 for the MCP server (claude.ai connectors): clients, codes, connected-app grants on mcp_tokens.
ALTER TABLE `mcp_tokens`
  ADD COLUMN `kind` VARCHAR(12) NOT NULL DEFAULT 'personal',
  ADD COLUMN `client_id` VARCHAR(64) NULL,
  ADD COLUMN `refresh_hash` VARCHAR(64) NULL,
  ADD COLUMN `prev_refresh_hash` VARCHAR(64) NULL,
  ADD COLUMN `refresh_expires_at` DATETIME(3) NULL,
  ADD UNIQUE INDEX `mcp_tokens_refresh_hash_key`(`refresh_hash`);

CREATE TABLE IF NOT EXISTS `oauth_clients` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `client_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `redirect_uris` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_used_at` DATETIME(3) NULL,
  UNIQUE INDEX `oauth_clients_client_id_key`(`client_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS `oauth_codes` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `code_hash` VARCHAR(64) NOT NULL,
  `client_id` VARCHAR(64) NOT NULL,
  `company_id` INT NOT NULL,
  `user_id` INT NOT NULL,
  `scope` VARCHAR(12) NOT NULL,
  `redirect_uri` VARCHAR(500) NOT NULL,
  `code_challenge` VARCHAR(64) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `used_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `oauth_codes_code_hash_key`(`code_hash`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;
