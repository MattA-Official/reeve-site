ALTER TABLE `usage_runtime_counts` ADD `claude_calls` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `usage_runtime_counts` ADD `claude_input_tokens` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `usage_runtime_counts` ADD `claude_output_tokens` integer DEFAULT 0 NOT NULL;