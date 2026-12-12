-- Team match (2v2): which team a player was on
ALTER TABLE `match_players` ADD COLUMN `team` TINYINT NULL;
