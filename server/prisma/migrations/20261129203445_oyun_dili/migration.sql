-- AlterTable
ALTER TABLE `user_settings` ADD COLUMN `language` VARCHAR(5) NOT NULL DEFAULT 'tr';

-- AlterTable
ALTER TABLE `users` MODIFY `avatar` VARCHAR(16) NOT NULL DEFAULT '😎';
