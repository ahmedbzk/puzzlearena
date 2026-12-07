-- AlterTable
ALTER TABLE `items` ADD COLUMN `managed` VARCHAR(8) NOT NULL DEFAULT 'code';

-- AlterTable
ALTER TABLE `users` ADD COLUMN `ban_reason` VARCHAR(160) NULL,
    ADD COLUMN `banned_at` DATETIME(3) NULL,
    ADD COLUMN `role` VARCHAR(12) NOT NULL DEFAULT 'player',
    MODIFY `avatar` VARCHAR(16) NOT NULL DEFAULT '😎';

-- CreateTable
CREATE TABLE `live_config` (
    `key` VARCHAR(32) NOT NULL,
    `value` MEDIUMTEXT NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,
    `updated_by` INTEGER NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `translations` (
    `lang` VARCHAR(8) NOT NULL,
    `key` VARCHAR(120) NOT NULL,
    `value` TEXT NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`lang`, `key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaigns` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(80) NOT NULL,
    `kind` VARCHAR(12) NOT NULL,
    `title` TEXT NOT NULL,
    `body` TEXT NOT NULL,
    `image_url` VARCHAR(255) NULL,
    `cta_route` VARCHAR(80) NULL,
    `cta_label` TEXT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `priority` INTEGER NOT NULL DEFAULT 0,
    `discount_pct` INTEGER NOT NULL DEFAULT 0,
    `bonus_pct` INTEGER NOT NULL DEFAULT 0,
    `boost_pct` INTEGER NOT NULL DEFAULT 100,
    `targets` VARCHAR(500) NOT NULL DEFAULT '',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `campaigns_active_starts_at_ends_at_idx`(`active`, `starts_at`, `ends_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `assets` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `file` VARCHAR(80) NOT NULL,
    `label` VARCHAR(120) NOT NULL DEFAULT '',
    `mime` VARCHAR(40) NOT NULL,
    `size` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by` INTEGER NULL,

    UNIQUE INDEX `assets_file_key`(`file`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `admin_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `admin_id` INTEGER NOT NULL,
    `admin_name` VARCHAR(24) NOT NULL,
    `action` VARCHAR(40) NOT NULL,
    `target` VARCHAR(120) NULL,
    `detail` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `admin_logs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
