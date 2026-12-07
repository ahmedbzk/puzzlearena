-- A store receipt (or a dev request id) can be credited only once.
CREATE UNIQUE INDEX `purchases_provider_external_id_key` ON `purchases`(`provider`, `external_id`);
