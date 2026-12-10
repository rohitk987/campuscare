CREATE TABLE `floors` (
	`id` text PRIMARY KEY NOT NULL,
	`building_id` text NOT NULL,
	`name` text NOT NULL,
	FOREIGN KEY (`building_id`) REFERENCES `buildings`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `floors_building_name` ON `floors` (`building_id`,`name`);--> statement-breakpoint
ALTER TABLE `locations` ADD `kind` text DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE `locations` ADD `faculty_only` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `faculty` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
INSERT INTO floors (id, building_id, name)
SELECT lower(hex(randomblob(16))), building_id, floor FROM locations GROUP BY building_id, floor;
