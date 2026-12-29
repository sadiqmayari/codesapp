-- Id of the reply CodesApp posted on a Facebook / Instagram comment, so it can be edited or deleted later.
ALTER TABLE `social_comments` ADD COLUMN `reply_external_id` VARCHAR(64) NULL;
