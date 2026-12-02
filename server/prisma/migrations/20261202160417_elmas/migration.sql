-- AlterTable
ALTER TABLE `items` ADD COLUMN `gem_price` INTEGER NULL;

-- AlterTable
ALTER TABLE `purchases` ADD COLUMN `gems` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `user_items` ADD COLUMN `currency` VARCHAR(8) NOT NULL DEFAULT 'coins';

-- AlterTable
ALTER TABLE `users` ADD COLUMN `gems` INTEGER NOT NULL DEFAULT 0,
    MODIFY `avatar` VARCHAR(16) NOT NULL DEFAULT '😎';

-- CreateTable
CREATE TABLE `gem_transactions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `amount` INTEGER NOT NULL,
    `balance_after` INTEGER NOT NULL,
    `reason` VARCHAR(24) NOT NULL,
    `ref_id` VARCHAR(64) NULL,
    `note` VARCHAR(160) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `gem_transactions_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `gem_transactions` ADD CONSTRAINT `gem_transactions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
