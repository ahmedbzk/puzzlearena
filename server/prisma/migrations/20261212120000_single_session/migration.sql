-- One signed-in device per account: the id of the latest sign-in; older tokens stop working.
ALTER TABLE `users` ADD COLUMN `session_id` VARCHAR(36) NULL;
