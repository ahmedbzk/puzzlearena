-- AlterTable
ALTER TABLE `users` MODIFY `avatar` VARCHAR(16) NOT NULL DEFAULT '😎';

-- CreateTable
CREATE TABLE `daily_challenge_runs` (
    `user_id` INTEGER NOT NULL,
    `day` VARCHAR(10) NOT NULL,
    `game_type` VARCHAR(16) NOT NULL,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `finished_at` DATETIME(3) NULL,
    `time_ms` INTEGER NULL,
    `mistakes` INTEGER NOT NULL DEFAULT 0,
    `moves` INTEGER NOT NULL DEFAULT 0,
    `finish_coins` INTEGER NOT NULL DEFAULT 0,
    `final_rank` INTEGER NULL,
    `reward_coins` INTEGER NOT NULL DEFAULT 0,
    `reward_gems` INTEGER NOT NULL DEFAULT 0,
    `claimed_at` DATETIME(3) NULL,

    INDEX `daily_challenge_runs_day_time_ms_idx`(`day`, `time_ms`),
    PRIMARY KEY (`user_id`, `day`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `daily_challenge_runs` ADD CONSTRAINT `daily_challenge_runs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
