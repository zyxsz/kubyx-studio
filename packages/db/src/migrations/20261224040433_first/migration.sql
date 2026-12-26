CREATE TABLE `items` (
	`id` text PRIMARY KEY,
	`threadId` text NOT NULL,
	`position` integer NOT NULL,
	`data` text NOT NULL,
	CONSTRAINT `fk_items_threadId_threads_id_fk` FOREIGN KEY (`threadId`) REFERENCES `threads`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`path` text NOT NULL UNIQUE,
	`openedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `threads` (
	`id` text PRIMARY KEY,
	`projectId` text NOT NULL,
	`title` text NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`effort` text NOT NULL,
	`accessMode` text NOT NULL,
	`sessionId` text,
	`branch` text,
	`status` text NOT NULL,
	`statusSince` integer NOT NULL,
	`reason` text,
	`resumeAt` integer,
	`settledAt` integer,
	`queued` text,
	`tokens` integer DEFAULT 0 NOT NULL,
	`tokenLimit` integer DEFAULT 200000 NOT NULL,
	`createdAt` integer NOT NULL,
	CONSTRAINT `fk_threads_projectId_projects_id_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `values` (
	`key` text PRIMARY KEY,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `items_thread` ON `items` (`threadId`,`position`);--> statement-breakpoint
CREATE INDEX `threads_project` ON `threads` (`projectId`);