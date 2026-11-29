-- Ticket audit (Nov-2026): settings blob, first-response time, assignee index. Additive only.
ALTER TABLE `companies` ADD COLUMN `ticket_settings` JSON NULL;
ALTER TABLE `support_tickets` ADD COLUMN `first_response_at` DATETIME(3) NULL;
CREATE INDEX `support_tickets_company_id_assigned_user_id_idx` ON `support_tickets`(`company_id`, `assigned_user_id`);
