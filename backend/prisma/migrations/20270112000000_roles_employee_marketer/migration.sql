-- Two new roles (additive enum values, full list kept in order):
--   employee = attendance only (check in/out, leave, own payslips), no team chat
--   marketer = performance marketer (Growth, Growth Lab, Competitors)
ALTER TABLE `users`
  MODIFY `role` ENUM(
    'super_admin', 'owner', 'admin', 'agent', 'finance', 'fulfillment',
    'content_manager', 'pr_manager', 'creative_executive',
    'social_media_executive', 'videographer', 'graphic_designer', 'member',
    'hr_manager', 'employee', 'marketer'
  ) NOT NULL;
