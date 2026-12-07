-- AlterTable
ALTER TABLE `users` ADD COLUMN `invite_code` VARCHAR(12) NULL,
    ADD COLUMN `recovery_hash` VARCHAR(100) NULL,
    ADD COLUMN `referral_rewarded_at` DATETIME(3) NULL,
    ADD COLUMN `referred_by_id` INTEGER NULL,
    MODIFY `avatar` VARCHAR(16) NOT NULL DEFAULT '😎';

-- CreateTable
CREATE TABLE `user_blocks` (
    `user_id` INTEGER NOT NULL,
    `blocked_id` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `user_blocks_blocked_id_idx`(`blocked_id`),
    PRIMARY KEY (`user_id`, `blocked_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `player_reports` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reporter_id` INTEGER NOT NULL,
    `target_id` INTEGER NOT NULL,
    `reason` VARCHAR(16) NOT NULL,
    `note` VARCHAR(300) NULL,
    `context` VARCHAR(64) NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'open',
    `handled_by` VARCHAR(32) NULL,
    `handled_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `player_reports_status_created_at_idx`(`status`, `created_at`),
    INDEX `player_reports_target_id_idx`(`target_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inbox_messages` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NULL,
    `kind` VARCHAR(16) NOT NULL DEFAULT 'admin',
    `title` TEXT NOT NULL,
    `body` TEXT NOT NULL,
    `coins` INTEGER NOT NULL DEFAULT 0,
    `gems` INTEGER NOT NULL DEFAULT 0,
    `energy` INTEGER NOT NULL DEFAULT 0,
    `item_id` VARCHAR(32) NULL,
    `sent_by` VARCHAR(32) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expires_at` DATETIME(3) NULL,

    INDEX `inbox_messages_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `inbox_messages_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inbox_states` (
    `message_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `read_at` DATETIME(3) NULL,
    `claimed_at` DATETIME(3) NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `inbox_states_user_id_idx`(`user_id`),
    PRIMARY KEY (`message_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `achievement_claims` (
    `user_id` INTEGER NOT NULL,
    `ach_id` VARCHAR(32) NOT NULL,
    `tier` INTEGER NOT NULL,
    `coins` INTEGER NOT NULL DEFAULT 0,
    `gems` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `ach_id`, `tier`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_activity` (
    `user_id` INTEGER NOT NULL,
    `day` VARCHAR(10) NOT NULL,

    INDEX `user_activity_day_idx`(`day`),
    PRIMARY KEY (`user_id`, `day`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `users_invite_code_key` ON `users`(`invite_code`);

-- AddForeignKey
ALTER TABLE `user_blocks` ADD CONSTRAINT `user_blocks_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_blocks` ADD CONSTRAINT `user_blocks_blocked_id_fkey` FOREIGN KEY (`blocked_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `player_reports` ADD CONSTRAINT `player_reports_reporter_id_fkey` FOREIGN KEY (`reporter_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `player_reports` ADD CONSTRAINT `player_reports_target_id_fkey` FOREIGN KEY (`target_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inbox_messages` ADD CONSTRAINT `inbox_messages_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inbox_states` ADD CONSTRAINT `inbox_states_message_id_fkey` FOREIGN KEY (`message_id`) REFERENCES `inbox_messages`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inbox_states` ADD CONSTRAINT `inbox_states_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `achievement_claims` ADD CONSTRAINT `achievement_claims_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_activity` ADD CONSTRAINT `user_activity_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- Backfill: days each player was active so far (Turkey time = UTC+3), from sign-ups, matches and daily rewards.
INSERT IGNORE INTO `user_activity` (`user_id`, `day`)
  SELECT `id`, DATE_FORMAT(DATE_ADD(`created_at`, INTERVAL 3 HOUR), '%Y-%m-%d') FROM `users`;
INSERT IGNORE INTO `user_activity` (`user_id`, `day`)
  SELECT DISTINCT mp.`user_id`, DATE_FORMAT(DATE_ADD(m.`created_at`, INTERVAL 3 HOUR), '%Y-%m-%d')
  FROM `match_players` mp JOIN `matches` m ON m.`id` = mp.`match_id` WHERE mp.`user_id` IS NOT NULL;
INSERT IGNORE INTO `user_activity` (`user_id`, `day`) SELECT `user_id`, `day` FROM `daily_claims`;
