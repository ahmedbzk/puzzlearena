-- Avatar values like 'art:aviatorraccoon' are longer than 16 characters: they were cut short.
ALTER TABLE `users` MODIFY `avatar` VARCHAR(64) NOT NULL DEFAULT '😎';
ALTER TABLE `match_players` MODIFY `avatar` VARCHAR(64) NOT NULL DEFAULT '';

-- Repair values that were cut at 16 characters (the full value is the catalog item's).
UPDATE `users` u JOIN `items` i ON i.`type` = 'avatar' AND CHAR_LENGTH(i.`value`) > 16 AND u.`avatar` = LEFT(i.`value`, 16)
SET u.`avatar` = i.`value`;
UPDATE `match_players` m JOIN `items` i ON i.`type` = 'avatar' AND CHAR_LENGTH(i.`value`) > 16 AND m.`avatar` = LEFT(i.`value`, 16)
SET m.`avatar` = i.`value`;
