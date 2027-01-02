-- Marketing plan, stage 5: reach and views per Page and month, read from Meta.
CREATE TABLE `social_reach` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `meta_page_id` INTEGER NOT NULL,
  `platform` VARCHAR(10) NOT NULL,
  `month` VARCHAR(7) NOT NULL,
  `reach` BIGINT NULL,
  `views` BIGINT NULL,
  `accounts` BIGINT NULL,
  `error` VARCHAR(255) NULL,
  `synced_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `social_reach_meta_page_id_platform_month_key`(`meta_page_id`, `platform`, `month`),
  INDEX `social_reach_company_id_month_idx`(`company_id`, `month`),
  PRIMARY KEY (`id`)
);
