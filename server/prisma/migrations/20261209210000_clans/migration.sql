-- Clans: members, join requests, clan chat, weekly points and the weekly chest.
-- CreateTable
CREATE TABLE `clans` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(20) NOT NULL,
    `tag` VARCHAR(4) NOT NULL,
    `badge` VARCHAR(32) NOT NULL,
    `color` VARCHAR(9) NOT NULL,
    `description` VARCHAR(160) NOT NULL DEFAULT '',
    `open` BOOLEAN NOT NULL DEFAULT true,
    `min_level` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `clans_name_key`(`name`),
    UNIQUE INDEX `clans_tag_key`(`tag`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `clan_members` (
    `user_id` INTEGER NOT NULL,
    `clan_id` INTEGER NOT NULL,
    `role` VARCHAR(10) NOT NULL DEFAULT 'member',
    `joined_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `clan_members_clan_id_idx`(`clan_id`),
    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `clan_requests` (
    `clan_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `clan_requests_user_id_idx`(`user_id`),
    PRIMARY KEY (`clan_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `clan_messages` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `clan_id` INTEGER NOT NULL,
    `user_id` INTEGER NULL,
    `name` VARCHAR(32) NOT NULL,
    `avatar` VARCHAR(64) NOT NULL,
    `text` VARCHAR(300) NOT NULL,
    `kind` VARCHAR(12) NOT NULL DEFAULT 'chat',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `clan_messages_clan_id_id_idx`(`clan_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `clan_week_points` (
    `clan_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `week` VARCHAR(8) NOT NULL,
    `points` INTEGER NOT NULL DEFAULT 0,

    INDEX `clan_week_points_week_clan_id_idx`(`week`, `clan_id`),
    PRIMARY KEY (`clan_id`, `user_id`, `week`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `clan_chest_claims` (
    `user_id` INTEGER NOT NULL,
    `week` VARCHAR(8) NOT NULL,
    `clan_id` INTEGER NOT NULL,
    `tier` INTEGER NOT NULL,
    `coins` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `week`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `clan_members` ADD CONSTRAINT `clan_members_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `clan_members` ADD CONSTRAINT `clan_members_clan_id_fkey` FOREIGN KEY (`clan_id`) REFERENCES `clans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `clan_requests` ADD CONSTRAINT `clan_requests_clan_id_fkey` FOREIGN KEY (`clan_id`) REFERENCES `clans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `clan_requests` ADD CONSTRAINT `clan_requests_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `clan_messages` ADD CONSTRAINT `clan_messages_clan_id_fkey` FOREIGN KEY (`clan_id`) REFERENCES `clans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `clan_week_points` ADD CONSTRAINT `clan_week_points_clan_id_fkey` FOREIGN KEY (`clan_id`) REFERENCES `clans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

