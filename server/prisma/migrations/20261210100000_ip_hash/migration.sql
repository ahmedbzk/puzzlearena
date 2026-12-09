-- Invite rewards: salted hashes of the sign-up / last login IP (never the address).
ALTER TABLE `users` ADD COLUMN `signup_ip_hash` VARCHAR(40) NULL,
    ADD COLUMN `last_ip_hash` VARCHAR(40) NULL;
