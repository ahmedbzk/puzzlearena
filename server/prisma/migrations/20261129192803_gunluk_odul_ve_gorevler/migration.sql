-- AlterTable
ALTER TABLE `users` MODIFY `avatar` VARCHAR(16) NOT NULL DEFAULT '😎';

-- CreateTable
CREATE TABLE `daily_claims` (
    `user_id` INTEGER NOT NULL,
    `day` VARCHAR(10) NOT NULL,
    `streak` INTEGER NOT NULL,
    `coins` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `day`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quest_claims` (
    `user_id` INTEGER NOT NULL,
    `day` VARCHAR(10) NOT NULL,
    `quest_id` VARCHAR(32) NOT NULL,
    `coins` INTEGER NOT NULL,
    `xp` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `day`, `quest_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `daily_claims` ADD CONSTRAINT `daily_claims_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quest_claims` ADD CONSTRAINT `quest_claims_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
