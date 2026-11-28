-- Index for the worker's stuck-'sending' sweep.
CREATE INDEX `messages_status_created_at_idx` ON `messages`(`status`, `created_at`);
