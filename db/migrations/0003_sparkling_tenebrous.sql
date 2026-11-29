CREATE TYPE "public"."attendance_status" AS ENUM('going', 'not_going');--> statement-breakpoint
CREATE TYPE "public"."social_platform" AS ENUM('github', 'gitlab', 'linkedin', 'x', 'facebook', 'instagram', 'threads', 'bluesky', 'youtube', 'tiktok', 'devto', 'medium', 'hashnode', 'stackoverflow', 'dribbble', 'behance', 'discord', 'website');--> statement-breakpoint
CREATE TABLE "event_attendance" (
	"event_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"status" "attendance_status" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_attendance_event_id_profile_id_pk" PRIMARY KEY("event_id","profile_id")
);
--> statement-breakpoint
ALTER TABLE "event_attendance" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "profile_social_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"platform" "social_platform" NOT NULL,
	"url" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profile_social_links_https" CHECK ("profile_social_links"."url" like 'https://%'),
	CONSTRAINT "profile_social_links_url_len" CHECK (char_length("profile_social_links"."url") <= 300)
);
--> statement-breakpoint
ALTER TABLE "profile_social_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "event_attendance" ADD CONSTRAINT "event_attendance_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_attendance" ADD CONSTRAINT "event_attendance_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_social_links" ADD CONSTRAINT "profile_social_links_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_attendance_event_status_idx" ON "event_attendance" USING btree ("event_id","status");--> statement-breakpoint
CREATE INDEX "event_attendance_profile_idx" ON "event_attendance" USING btree ("profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "profile_social_links_profile_url_key" ON "profile_social_links" USING btree ("profile_id","url");--> statement-breakpoint
CREATE INDEX "profile_social_links_profile_idx" ON "profile_social_links" USING btree ("profile_id","sort_order");