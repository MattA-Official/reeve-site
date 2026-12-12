-- config_versions holds the bot's config bundle (files) instead of one TOML text; server_health is new.
-- The table is empty wherever 0001 has run.
ALTER TABLE `config_versions` DROP COLUMN `toml`;--> statement-breakpoint
CREATE TABLE `server_health` (
	`server_id` text PRIMARY KEY NOT NULL,
	`gateway_connected` integer NOT NULL,
	`last_batch_at` integer,
	`last_review_at` integer,
	`config_version` integer,
	`measured_at` integer NOT NULL,
	`received_at` integer NOT NULL,
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `config_versions` ADD `files` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `config_versions` ADD `request_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `config_versions_request` ON `config_versions` (`server_id`,`request_id`);