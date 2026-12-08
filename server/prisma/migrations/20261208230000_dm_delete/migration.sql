-- Private messages: delete for both sides (kept for reports), clear on one side.
ALTER TABLE `chat_messages` ADD COLUMN `deleted_at` DATETIME(3) NULL,
    ADD COLUMN `hidden_from` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `hidden_to` BOOLEAN NOT NULL DEFAULT false;
