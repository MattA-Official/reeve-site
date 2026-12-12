CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `admin_audit` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`operator_id` text NOT NULL,
	`action` text NOT NULL,
	`server_id` text,
	`reason` text NOT NULL,
	`at` integer NOT NULL,
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `admin_audit_at` ON `admin_audit` (`at`);--> statement-breakpoint
CREATE INDEX `admin_audit_server` ON `admin_audit` (`server_id`,`at`);--> statement-breakpoint
CREATE TABLE `config_versions` (
	`server_id` text NOT NULL,
	`version` integer NOT NULL,
	`toml` text NOT NULL,
	`hash` text NOT NULL,
	`saved_from` text NOT NULL,
	`saved_by` text NOT NULL,
	`saved_at` integer NOT NULL,
	`validation` text NOT NULL,
	`validation_errors` text,
	`live` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`server_id`, `version`),
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `config_versions_one_live` ON `config_versions` (`server_id`) WHERE "config_versions"."live" = 1;--> statement-breakpoint
CREATE TABLE `entitlements` (
	`server_id` text PRIMARY KEY NOT NULL,
	`monthly_allowance` integer NOT NULL,
	`grace_ends_at` integer,
	`limited_from` integer,
	`payg_budget_pence` integer,
	`bring_your_own_keys` integer DEFAULT false NOT NULL,
	`source` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "entitlements_allowance_not_negative" CHECK("entitlements"."monthly_allowance" >= 0)
);
--> statement-breakpoint
CREATE TABLE `exports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`server_id` text NOT NULL,
	`requested_by` text NOT NULL,
	`state` text NOT NULL,
	`object_key` text,
	`requested_at` integer NOT NULL,
	`expires_at` integer,
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requested_by`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `exports_server` ON `exports` (`server_id`,`requested_at`);--> statement-breakpoint
CREATE TABLE `lifecycle_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`server_id` text NOT NULL,
	`from_state` text,
	`to_state` text NOT NULL,
	`reason` text NOT NULL,
	`actor_type` text NOT NULL,
	`actor_id` text,
	`at` integer NOT NULL,
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `lifecycle_events_server` ON `lifecycle_events` (`server_id`,`at`);--> statement-breakpoint
CREATE TABLE `message_packs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`server_id` text NOT NULL,
	`units_bought` integer NOT NULL,
	`units_left` integer NOT NULL,
	`bought_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`stripe_payment_id` text,
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "message_packs_units_left" CHECK("message_packs"."units_left" >= 0 AND "message_packs"."units_left" <= "message_packs"."units_bought")
);
--> statement-breakpoint
CREATE INDEX `message_packs_server` ON `message_packs` (`server_id`,`bought_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `message_packs_stripe_payment` ON `message_packs` (`stripe_payment_id`);--> statement-breakpoint
CREATE TABLE `plans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`member_limit` integer NOT NULL,
	`monthly_units` integer NOT NULL,
	`triage_limit` integer NOT NULL,
	`unit_rates` text NOT NULL,
	`support_level` text NOT NULL,
	`monthly_price_pence` integer NOT NULL,
	`stripe_price_id` text,
	`active_from` integer NOT NULL,
	`active_to` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plans_key_active_from` ON `plans` (`key`,`active_from`);--> statement-breakpoint
CREATE TABLE `server_managers` (
	`server_id` text NOT NULL,
	`account_id` text NOT NULL,
	`is_owner` integer NOT NULL,
	`checked_at` integer NOT NULL,
	PRIMARY KEY(`server_id`, `account_id`),
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `server_managers_account` ON `server_managers` (`account_id`);--> statement-breakpoint
CREATE TABLE `servers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`approximate_member_count` integer,
	`member_count_read_at` integer,
	`state` text NOT NULL,
	`owner_account_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `servers_state` ON `servers` (`state`);--> statement-breakpoint
CREATE INDEX `servers_owner` ON `servers` (`owner_account_id`);--> statement-breakpoint
CREATE TABLE `subscriptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`server_id` text NOT NULL,
	`plan_id` integer NOT NULL,
	`stripe_customer_id` text NOT NULL,
	`stripe_subscription_id` text NOT NULL,
	`status` text NOT NULL,
	`trial_ends_at` integer,
	`current_period_start` integer,
	`current_period_end` integer,
	`cancel_at_period_end` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subscriptions_stripe_id` ON `subscriptions` (`stripe_subscription_id`);--> statement-breakpoint
CREATE INDEX `subscriptions_server` ON `subscriptions` (`server_id`);--> statement-breakpoint
CREATE TABLE `usage_hourly` (
	`server_id` text NOT NULL,
	`hour` integer NOT NULL,
	`source` text NOT NULL,
	`gate_units` integer DEFAULT 0 NOT NULL,
	`full_units` integer DEFAULT 0 NOT NULL,
	`edit_units` integer DEFAULT 0 NOT NULL,
	`triage_count` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`server_id`, `hour`, `source`),
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `usage_leases` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` text NOT NULL,
	`units_issued` integer NOT NULL,
	`units_returned` integer,
	`issued_at` integer NOT NULL,
	`settled_at` integer,
	FOREIGN KEY (`server_id`) REFERENCES `servers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "usage_leases_returned" CHECK("usage_leases"."units_returned" IS NULL OR ("usage_leases"."units_returned" >= 0 AND "usage_leases"."units_returned" <= "usage_leases"."units_issued"))
);
--> statement-breakpoint
CREATE INDEX `usage_leases_server` ON `usage_leases` (`server_id`,`issued_at`);--> statement-breakpoint
CREATE TABLE `webhook_events` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`received_at` integer NOT NULL,
	`processed_at` integer
);
