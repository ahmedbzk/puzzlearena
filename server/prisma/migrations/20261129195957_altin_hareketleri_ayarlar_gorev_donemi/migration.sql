-- AlterTable
ALTER TABLE `quest_claims` ADD COLUMN `period` VARCHAR(8) NOT NULL DEFAULT 'daily';

-- AlterTable
ALTER TABLE `users` MODIFY `avatar` VARCHAR(16) NOT NULL DEFAULT '😎';

-- CreateTable
CREATE TABLE `coin_transactions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `amount` INTEGER NOT NULL,
    `balance_after` INTEGER NOT NULL,
    `reason` VARCHAR(24) NOT NULL,
    `ref_id` VARCHAR(64) NULL,
    `note` VARCHAR(160) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `coin_transactions_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_settings` (
    `user_id` INTEGER NOT NULL,
    `master_volume` INTEGER NOT NULL DEFAULT 80,
    `sfx_volume` INTEGER NOT NULL DEFAULT 80,
    `ui_volume` INTEGER NOT NULL DEFAULT 60,
    `muted` BOOLEAN NOT NULL DEFAULT false,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `coin_transactions` ADD CONSTRAINT `coin_transactions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_settings` ADD CONSTRAINT `user_settings_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
