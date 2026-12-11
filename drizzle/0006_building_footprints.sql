ALTER TABLE `buildings` ADD `footprint_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `buildings_org_footprint` ON `buildings` (`org_id`,`footprint_key`);