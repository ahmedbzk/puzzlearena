-- Daily login reward: the day of the 7-day track this claim paid (1..7). It follows the
-- calendar, so a missed day is skipped instead of resetting the track. 0 = older claim.
ALTER TABLE `daily_claims` ADD COLUMN `track_day` INTEGER NOT NULL DEFAULT 0;
