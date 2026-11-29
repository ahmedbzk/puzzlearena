-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `username` VARCHAR(24) NOT NULL,
    `email` VARCHAR(191) NULL,
    `password_hash` VARCHAR(100) NULL,
    `steam_id` VARCHAR(32) NULL,
    `avatar` VARCHAR(16) NOT NULL DEFAULT '😎',
    `frame_item_id` VARCHAR(32) NULL,
    `table_item_id` VARCHAR(32) NULL,
    `xp` INTEGER NOT NULL DEFAULT 0,
    `coins` INTEGER NOT NULL DEFAULT 100,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_login_at` DATETIME(3) NULL,

    UNIQUE INDEX `users_username_key`(`username`),
    UNIQUE INDEX `users_email_key`(`email`),
    UNIQUE INDEX `users_steam_id_key`(`steam_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `matches` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `game_type` VARCHAR(16) NOT NULL DEFAULT 'jigsaw',
    `ranked` BOOLEAN NOT NULL DEFAULT false,
    `mode` INTEGER NOT NULL,
    `piece_count` INTEGER NOT NULL,
    `seed` INTEGER UNSIGNED NOT NULL,
    `picture` VARCHAR(32) NOT NULL,
    `player_count` INTEGER NOT NULL DEFAULT 1,
    `winner_name` VARCHAR(32) NULL,
    `winner_user_id` INTEGER NULL,
    `started_at` DATETIME(3) NULL,
    `ended_at` DATETIME(3) NULL,
    `duration_ms` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `matches_game_type_mode_idx`(`game_type`, `mode`),
    INDEX `matches_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `match_players` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `match_id` INTEGER NOT NULL,
    `user_id` INTEGER NULL,
    `is_bot` BOOLEAN NOT NULL DEFAULT false,
    `name` VARCHAR(32) NOT NULL DEFAULT '',
    `avatar` VARCHAR(16) NOT NULL DEFAULT '',
    `bot_name` VARCHAR(32) NULL,
    `placement` INTEGER NOT NULL,
    `finish_time_ms` INTEGER NULL,
    `progress` INTEGER NOT NULL,
    `xp_gained` INTEGER NOT NULL DEFAULT 0,
    `coins_gained` INTEGER NOT NULL DEFAULT 0,
    `rating_before` INTEGER NULL,
    `rating_change` INTEGER NULL,
    `moves` INTEGER NULL,
    `preview_used` BOOLEAN NULL,
    `ghost_used` BOOLEAN NULL,
    `edges_used` BOOLEAN NULL,

    INDEX `match_players_user_id_idx`(`user_id`),
    INDEX `match_players_match_id_idx`(`match_id`),
    INDEX `match_players_finish_time_ms_idx`(`finish_time_ms`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `items` (
    `id` VARCHAR(32) NOT NULL,
    `type` VARCHAR(16) NOT NULL,
    `name` VARCHAR(48) NOT NULL,
    `description` VARCHAR(160) NOT NULL,
    `price` INTEGER NOT NULL,
    `value` VARCHAR(255) NOT NULL,
    `rarity` VARCHAR(16) NOT NULL DEFAULT 'common',
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_items` (
    `user_id` INTEGER NOT NULL,
    `item_id` VARCHAR(32) NOT NULL,
    `price_paid` INTEGER NOT NULL,
    `acquired_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `item_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_ratings` (
    `user_id` INTEGER NOT NULL,
    `game_type` VARCHAR(16) NOT NULL,
    `rating` INTEGER NOT NULL DEFAULT 1000,
    `peak_rating` INTEGER NOT NULL DEFAULT 1000,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `user_ratings_game_type_rating_idx`(`game_type`, `rating`),
    PRIMARY KEY (`user_id`, `game_type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchases` (
    `id` VARCHAR(36) NOT NULL,
    `user_id` INTEGER NOT NULL,
    `package_id` VARCHAR(32) NOT NULL,
    `coins` INTEGER NOT NULL,
    `price_cents` INTEGER NOT NULL,
    `currency` VARCHAR(3) NOT NULL DEFAULT 'USD',
    `provider` VARCHAR(16) NOT NULL,
    `status` VARCHAR(16) NOT NULL,
    `external_id` VARCHAR(64) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,

    INDEX `purchases_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `match_players` ADD CONSTRAINT `match_players_match_id_fkey` FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `match_players` ADD CONSTRAINT `match_players_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_items` ADD CONSTRAINT `user_items_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_items` ADD CONSTRAINT `user_items_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_ratings` ADD CONSTRAINT `user_ratings_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchases` ADD CONSTRAINT `purchases_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

