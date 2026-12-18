-- CodesApp MCP server: personal access tokens (sha256 only).
CREATE TABLE IF NOT EXISTS `mcp_tokens` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `company_id` INT NOT NULL,
  `user_id` INT NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `token_hash` VARCHAR(64) NOT NULL,
  `hint` VARCHAR(8) NOT NULL,
  `scope` VARCHAR(12) NOT NULL DEFAULT 'read',
  `last_used_at` DATETIME(3) NULL,
  `expires_at` DATETIME(3) NULL,
  `revoked_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `mcp_tokens_token_hash_key`(`token_hash`),
  INDEX `mcp_tokens_company_id_idx`(`company_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;
