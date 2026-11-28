-- Inbox audit (Dec-2026): send idempotency + thread paging index.
-- Old retries could leave the same client id on two rows: keep the oldest.
UPDATE `messages` m
JOIN (
  SELECT `company_id`, `client_id`, MIN(`id`) AS keep_id
  FROM `messages`
  WHERE `client_id` IS NOT NULL
  GROUP BY `company_id`, `client_id`
  HAVING COUNT(*) > 1
) d ON m.`company_id` = d.`company_id` AND m.`client_id` = d.`client_id` AND m.`id` <> d.keep_id
SET m.`client_id` = NULL;

CREATE UNIQUE INDEX `messages_company_id_client_id_key` ON `messages`(`company_id`, `client_id`);
CREATE INDEX `messages_conversation_id_timestamp_id_idx` ON `messages`(`conversation_id`, `timestamp`, `id`);
