-- Team chat: reply to a message (quote). NULL = not a reply.
ALTER TABLE `internal_messages` ADD COLUMN `reply_to_id` INT NULL;
