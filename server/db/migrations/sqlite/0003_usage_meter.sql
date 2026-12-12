-- usage_leases is empty everywhere (nothing wrote it before C5), so it is rebuilt rather than altered:
-- SQLite cannot add NOT NULL columns without a default.
CREATE TABLE `usage_periods` (
	`server_id` text NOT NULL,
	`period_start` integer NOT NULL,
	`period_end` integer NOT NULL,
	`allowance` integer NOT NULL,
	`allowance_used` integer DEFAULT 0 NOT NULL,
	`payg_limit` integer DEFAULT 0 NOT NULL,
	`payg_used` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`server_id`, `period_start`),
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "usage_periods_allowance" CHECK("usage_periods"."allowance_used" >= 0 AND "usage_periods"."allowance_used" <= "usage_periods"."allowance"),
	CONSTRAINT "usage_periods_payg" CHECK("usage_periods"."payg_used" >= 0 AND "usage_periods"."payg_used" <= "usage_periods"."payg_limit")
);
--> statement-breakpoint
DROP TABLE `usage_leases`;--> statement-breakpoint
CREATE TABLE `usage_leases` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` text NOT NULL,
	`units_issued` integer NOT NULL,
	`from_allowance` integer DEFAULT 0 NOT NULL,
	`from_payg` integer DEFAULT 0 NOT NULL,
	`from_byok` integer DEFAULT 0 NOT NULL,
	`pack_spends` text DEFAULT '[]' NOT NULL,
	`period_start` integer NOT NULL,
	`request_id` text NOT NULL,
	`units_returned` integer,
	`settled_by` text,
	`issued_at` integer NOT NULL,
	`settled_at` integer,
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "usage_leases_returned" CHECK("usage_leases"."units_returned" IS NULL OR ("usage_leases"."units_returned" >= 0 AND "usage_leases"."units_returned" <= "usage_leases"."units_issued"))
);
--> statement-breakpoint
CREATE INDEX `usage_leases_server` ON `usage_leases` (`server_id`,`issued_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `usage_leases_request` ON `usage_leases` (`server_id`,`request_id`);
