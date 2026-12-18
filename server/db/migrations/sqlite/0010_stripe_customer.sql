ALTER TABLE `accounts` ADD `stripe_customer_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `accounts_stripe_customer` ON `accounts` (`stripe_customer_id`);