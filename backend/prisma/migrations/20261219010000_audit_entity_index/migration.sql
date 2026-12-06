-- Order drawer Activity reads audit rows per entity (order audit trail).
CREATE INDEX `audit_logs_company_entity_idx` ON `audit_logs`(`company_id`, `entity`, `entity_id`);
