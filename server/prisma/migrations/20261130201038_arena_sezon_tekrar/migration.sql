-- AlterTable
ALTER TABLE `matches` ADD COLUMN `kind` VARCHAR(12) NOT NULL DEFAULT 'bots',
    ADD COLUMN `room_code` VARCHAR(8) NULL,
    ADD COLUMN `variant` VARCHAR(12) NOT NULL DEFAULT 'classic';

-- AlterTable
ALTER TABLE `users` MODIFY `avatar` VARCHAR(16) NOT NULL DEFAULT '😎';

-- CreateTable
CREATE TABLE `match_replays` (
    `match_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `duration_ms` INTEGER NOT NULL,
    `data` MEDIUMTEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`match_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `daily_results` (
    `user_id` INTEGER NOT NULL,
    `game_type` VARCHAR(16) NOT NULL,
    `day` VARCHAR(10) NOT NULL,
    `time_ms` INTEGER NOT NULL,
    `match_id` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `daily_results_game_type_day_time_ms_idx`(`game_type`, `day`, `time_ms`),
    PRIMARY KEY (`user_id`, `game_type`, `day`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `rush_results` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `game_type` VARCHAR(16) NOT NULL,
    `score` INTEGER NOT NULL,
    `pieces` INTEGER NOT NULL,
    `match_id` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `rush_results_game_type_score_idx`(`game_type`, `score`),
    INDEX `rush_results_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `season_progress` (
    `user_id` INTEGER NOT NULL,
    `season_key` VARCHAR(7) NOT NULL,
    `xp` INTEGER NOT NULL DEFAULT 0,
    `premium` BOOLEAN NOT NULL DEFAULT false,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `season_progress_season_key_xp_idx`(`season_key`, `xp`),
    PRIMARY KEY (`user_id`, `season_key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `season_claims` (
    `user_id` INTEGER NOT NULL,
    `season_key` VARCHAR(7) NOT NULL,
    `tier` INTEGER NOT NULL,
    `track` VARCHAR(8) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `season_key`, `tier`, `track`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `season_results` (
    `user_id` INTEGER NOT NULL,
    `season_key` VARCHAR(7) NOT NULL,
    `game_type` VARCHAR(16) NOT NULL,
    `final_rating` INTEGER NOT NULL,
    `peak_rating` INTEGER NOT NULL,
    `tier` VARCHAR(16) NOT NULL,
    `reward_coins` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `season_key`, `game_type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `app_state` (
    `key` VARCHAR(32) NOT NULL,
    `value` VARCHAR(191) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `matches_game_type_kind_idx` ON `matches`(`game_type`, `kind`);

-- AddForeignKey
ALTER TABLE `match_replays` ADD CONSTRAINT `match_replays_match_id_fkey` FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `match_replays` ADD CONSTRAINT `match_replays_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `daily_results` ADD CONSTRAINT `daily_results_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rush_results` ADD CONSTRAINT `rush_results_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `season_progress` ADD CONSTRAINT `season_progress_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `season_claims` ADD CONSTRAINT `season_claims_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `season_results` ADD CONSTRAINT `season_results_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
