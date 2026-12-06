-- AlterTable
ALTER TABLE `match_players` ADD COLUMN `practice` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `user_settings` ADD COLUMN `music_volume` INTEGER NOT NULL DEFAULT 45;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `energy` INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN `energy_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `energy_day` VARCHAR(10) NOT NULL DEFAULT '',
    ADD COLUMN `last_seen_at` DATETIME(3) NULL,
    MODIFY `avatar` VARCHAR(16) NOT NULL DEFAULT '😎';

-- CreateTable
CREATE TABLE `friendships` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `friend_id` INTEGER NOT NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'pending',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `friendships_friend_id_idx`(`friend_id`),
    UNIQUE INDEX `friendships_user_id_friend_id_key`(`user_id`, `friend_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `friendships` ADD CONSTRAINT `friendships_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `friendships` ADD CONSTRAINT `friendships_friend_id_fkey` FOREIGN KEY (`friend_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
