ALTER TABLE `threads` ADD `agent` text DEFAULT 'plain' NOT NULL;--> statement-breakpoint
ALTER TABLE `threads` ADD `leads` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `threads` ADD `alone` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `threads` ADD `alert` text;