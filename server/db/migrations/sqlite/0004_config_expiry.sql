-- Rebuilt to make saved_by nullable. Nothing references config_versions, so no foreign-key pragmas are
-- needed (D1 refuses PRAGMA foreign_keys=OFF anyway).
CREATE TABLE `__new_config_versions` (
	`server_id` text NOT NULL,
	`version` integer NOT NULL,
	`files` text DEFAULT '{}' NOT NULL,
	`hash` text NOT NULL,
	`saved_from` text NOT NULL,
	`saved_by` text,
	`changed_key` text,
	`saved_at` integer NOT NULL,
	`validation` text NOT NULL,
	`validation_errors` text,
	`live` integer DEFAULT false NOT NULL,
	`request_id` text,
	PRIMARY KEY(`server_id`, `version`),
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_config_versions`("server_id", "version", "files", "hash", "saved_from", "saved_by", "changed_key", "saved_at", "validation", "validation_errors", "live", "request_id") SELECT "server_id", "version", "files", "hash", "saved_from", "saved_by", NULL, "saved_at", "validation", "validation_errors", "live", "request_id" FROM `config_versions`;--> statement-breakpoint
DROP TABLE `config_versions`;--> statement-breakpoint
ALTER TABLE `__new_config_versions` RENAME TO `config_versions`;--> statement-breakpoint
CREATE UNIQUE INDEX `config_versions_request` ON `config_versions` (`server_id`,`request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `config_versions_one_live` ON `config_versions` (`server_id`) WHERE "config_versions"."live" = 1;