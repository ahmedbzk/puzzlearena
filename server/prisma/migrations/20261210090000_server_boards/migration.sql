-- Bot matches: the server picks the board and the bots, memory cards are revealed one by one.
ALTER TABLE `match_tickets` ADD COLUMN `seed` INTEGER NULL,
    ADD COLUMN `bots` VARCHAR(64) NULL,
    ADD COLUMN `flip_log` TEXT NULL;

-- Günün Oyunu memory: the flips are kept on the server.
ALTER TABLE `daily_challenge_runs` ADD COLUMN `flip_log` TEXT NULL;
