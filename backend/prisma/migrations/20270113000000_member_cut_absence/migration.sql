-- Relaxed / Flexible members: cut pay for absent and half days (false = full pay).
ALTER TABLE `users` ADD COLUMN `attendance_cut_absence` BOOLEAN NOT NULL DEFAULT false;

-- Replaces the two short-lived payroll policy switches: keep the choice of any
-- workspace that had already turned one on.
UPDATE `users` u JOIN `companies` c ON c.`id` = u.`company_id`
SET u.`attendance_cut_absence` = true
WHERE (u.`attendance_exempt_late` = true AND REPLACE(CAST(c.`attendance_payroll_policy` AS CHAR), ' ', '') LIKE '%"cutAbsenceFlexible":true%')
   OR (u.`attendance_exempt_late` = false AND u.`attendance_never_late` = true AND REPLACE(CAST(c.`attendance_payroll_policy` AS CHAR), ' ', '') LIKE '%"cutAbsenceRelaxed":true%');
