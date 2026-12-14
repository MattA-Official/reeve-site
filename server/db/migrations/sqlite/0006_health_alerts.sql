CREATE TABLE `health_alerts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`server_id` text NOT NULL,
	`problem` text NOT NULL,
	`started_at` integer NOT NULL,
	`cleared_at` integer,
	`start_sent_at` integer,
	`clear_sent_at` integer,
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `health_alerts_open` ON `health_alerts` (`server_id`,`cleared_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `health_alerts_one_open` ON `health_alerts` (`server_id`,`problem`) WHERE "health_alerts"."cleared_at" is null;--> statement-breakpoint
ALTER TABLE `server_health` ADD `config_loaded_at` integer;--> statement-breakpoint
ALTER TABLE `server_health` ADD `last_backup_at` integer;--> statement-breakpoint
ALTER TABLE `server_health` ADD `backups_reported` integer DEFAULT false NOT NULL;