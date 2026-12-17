-- Errors players hit in the browser or the Android app ("Hatalar" in the panel).
CREATE TABLE `client_errors` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `fingerprint` VARCHAR(64) NOT NULL,
    `message` VARCHAR(500) NOT NULL,
    `stack` TEXT NULL,
    `url` VARCHAR(255) NULL,
    `platform` VARCHAR(16) NOT NULL,
    `user_agent` VARCHAR(255) NULL,
    `user_id` INTEGER NULL,
    `count` INTEGER NOT NULL DEFAULT 1,
    `first_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `client_errors_fingerprint_key`(`fingerprint`),
    INDEX `client_errors_last_at_idx`(`last_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
