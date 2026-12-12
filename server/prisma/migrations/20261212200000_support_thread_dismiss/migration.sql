-- Bell: deletable notifications
ALTER TABLE `notifications` ADD COLUMN `dismissible` BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE `notification_reads` ADD COLUMN `hidden` BOOLEAN NOT NULL DEFAULT false;

-- Support: conversations
ALTER TABLE `support_tickets` ADD COLUMN `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

CREATE TABLE `support_messages` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `ticket_id` INTEGER NOT NULL,
    `sender` VARCHAR(8) NOT NULL,
    `author` VARCHAR(32) NULL,
    `text` VARCHAR(1000) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `support_messages_ticket_id_created_at_idx`(`ticket_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `support_messages` ADD CONSTRAINT `support_messages_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Earlier single answers become the first team message
INSERT INTO `support_messages` (`ticket_id`, `sender`, `author`, `text`, `created_at`)
SELECT `id`, 'team', `handled_by`, `reply`, COALESCE(`handled_at`, CURRENT_TIMESTAMP(3)) FROM `support_tickets` WHERE `reply` IS NOT NULL;
UPDATE `support_tickets` SET `updated_at` = COALESCE(`handled_at`, `created_at`);
