-- App design per workspace, set by the super-admin: NULL / 'legacy' = the
-- current design, 'new' = the redesigned app ("parcel slip" look).
ALTER TABLE `companies` ADD COLUMN `ui_design` VARCHAR(8) NULL;
