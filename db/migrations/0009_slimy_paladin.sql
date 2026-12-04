CREATE TYPE "public"."profession" AS ENUM('developer', 'designer', 'data_engineer', 'cybersecurity', 'devops', 'cloud_engineer', 'other');--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "profession" "profession";--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "listed_in_directory" boolean DEFAULT true NOT NULL;