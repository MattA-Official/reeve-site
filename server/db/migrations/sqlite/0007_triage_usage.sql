CREATE TABLE `usage_runtime_counts` (
	`server_id` text NOT NULL,
	`hour` integer NOT NULL,
	`embed_calls` integer NOT NULL,
	`embedded_messages` integer NOT NULL,
	`checks` integer NOT NULL,
	`check_input_tokens` integer NOT NULL,
	`received_at` integer NOT NULL,
	PRIMARY KEY(`server_id`, `hour`),
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `usage_hourly` ADD `screened_messages` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `usage_hourly` ADD `triage_checks` integer DEFAULT 0 NOT NULL;