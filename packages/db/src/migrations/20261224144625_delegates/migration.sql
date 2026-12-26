ALTER TABLE `threads` ADD `parentId` text REFERENCES threads(id) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE `threads` ADD `origin` text DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE `threads` ADD `owesReport` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `threads` ADD `fast` integer DEFAULT false NOT NULL;