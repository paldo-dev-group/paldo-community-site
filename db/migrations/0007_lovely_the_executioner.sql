ALTER TABLE "events" ADD COLUMN "cover_path" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "cover_thumb_path" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "cover_origin" text;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_cover_all_or_none" CHECK (("events"."cover_path" is null and "events"."cover_thumb_path" is null and "events"."cover_origin" is null) or ("events"."cover_path" is not null and "events"."cover_thumb_path" is not null and "events"."cover_origin" in ('link', 'upload')));