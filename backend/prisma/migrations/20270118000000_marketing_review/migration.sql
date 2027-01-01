-- Marketing plan, stage 4: actions and the Monday review.
CREATE TABLE `plan_actions` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `text` VARCHAR(500) NOT NULL,
  `reason` VARCHAR(255) NULL,
  `source_key` VARCHAR(120) NULL,
  `user_id` INTEGER NULL,
  `due_on` DATE NULL,
  `done_at` DATETIME(3) NULL,
  `done_by` INTEGER NULL,
  `created_by` INTEGER NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `plan_actions_company_id_done_at_idx`(`company_id`, `done_at`),
  PRIMARY KEY (`id`)
);

CREATE TABLE `plan_reviews` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `company_id` INTEGER NOT NULL,
  `week` DATE NOT NULL,
  `data` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `plan_reviews_company_id_week_key`(`company_id`, `week`),
  PRIMARY KEY (`id`)
);
