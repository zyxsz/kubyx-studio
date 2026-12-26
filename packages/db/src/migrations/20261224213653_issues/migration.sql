CREATE TABLE `issues` (
	`id` text PRIMARY KEY,
	`projectId` text NOT NULL,
	`data` text NOT NULL,
	CONSTRAINT `fk_issues_projectId_projects_id_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `plans` (
	`id` text PRIMARY KEY,
	`projectId` text NOT NULL,
	`data` text NOT NULL,
	CONSTRAINT `fk_plans_projectId_projects_id_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `issues_project` ON `issues` (`projectId`);--> statement-breakpoint
CREATE INDEX `plans_project` ON `plans` (`projectId`);