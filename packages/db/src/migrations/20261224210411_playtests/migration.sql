CREATE TABLE `playtests` (
	`id` text PRIMARY KEY,
	`projectId` text NOT NULL,
	`startedAt` integer NOT NULL,
	`data` text NOT NULL,
	CONSTRAINT `fk_playtests_projectId_projects_id_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `playtests_project` ON `playtests` (`projectId`);