CREATE TYPE "public"."account_status" AS ENUM('active', 'suspended', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."announcement_decision" AS ENUM('announce_now', 'digest', 'none');--> statement-breakpoint
CREATE TYPE "public"."event_format" AS ENUM('online', 'in_person', 'hybrid');--> statement-breakpoint
CREATE TYPE "public"."event_status" AS ENUM('pending_review', 'changes_requested', 'withdrawn', 'rejected', 'expired', 'published', 'unpublished', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."announcement_job_status" AS ENUM('pending', 'posted_manually', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."announcement_job_type" AS ENUM('new_event', 'update', 'cancelled', 'digest');--> statement-breakpoint
CREATE TYPE "public"."review_decision" AS ENUM('approved', 'changes_requested', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."revision_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('member', 'moderator', 'admin');--> statement-breakpoint
CREATE TYPE "public"."visibility" AS ENUM('members', 'public');--> statement-breakpoint
CREATE TABLE "announcement_destinations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" text NOT NULL,
	"provider" text DEFAULT 'manual' NOT NULL,
	"provider_group_ref" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"environment" text DEFAULT 'development' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "announcement_destinations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "announcement_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"destination_id" uuid NOT NULL,
	"type" "announcement_job_type" NOT NULL,
	"revision" integer,
	"idempotency_key" text NOT NULL,
	"payload_text" text NOT NULL,
	"status" "announcement_job_status" DEFAULT 'pending' NOT NULL,
	"posted_by" uuid,
	"posted_at" timestamp with time zone,
	"skip_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "announcement_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "event_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"reviewer_id" uuid NOT NULL,
	"decision" "review_decision" NOT NULL,
	"reason" text,
	"announcement_decision" "announcement_decision",
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "event_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"proposed_fields" jsonb NOT NULL,
	"author_id" uuid NOT NULL,
	"status" "revision_status" DEFAULT 'pending' NOT NULL,
	"reviewer_id" uuid,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "event_revisions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"short_id" text NOT NULL,
	"slug" text NOT NULL,
	"creator_id" uuid NOT NULL,
	"url" text NOT NULL,
	"canonical_url" text NOT NULL,
	"title" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"timezone" text DEFAULT 'Asia/Manila' NOT NULL,
	"format" "event_format",
	"location" text,
	"note" text,
	"is_paldo_organized" boolean DEFAULT false NOT NULL,
	"status" "event_status" DEFAULT 'pending_review' NOT NULL,
	"show_attribution" boolean DEFAULT true NOT NULL,
	"announce_requested" boolean DEFAULT true NOT NULL,
	"current_revision" integer DEFAULT 1 NOT NULL,
	"published_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_ends_after_start" CHECK ("events"."ends_at" is null or "events"."ends_at" >= "events"."starts_at"),
	CONSTRAINT "events_url_https" CHECK ("events"."url" like 'https://%'),
	CONSTRAINT "events_title_len" CHECK (char_length("events"."title") between 1 and 120),
	CONSTRAINT "events_note_len" CHECK ("events"."note" is null or char_length("events"."note") <= 280),
	CONSTRAINT "events_location_len" CHECK ("events"."location" is null or char_length("events"."location") <= 120)
);
--> statement-breakpoint
ALTER TABLE "events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"display_name" text NOT NULL,
	"headline" text,
	"bio" text,
	"location" text,
	"skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"open_to" text[] DEFAULT '{}'::text[] NOT NULL,
	"avatar_path" text,
	"oauth_avatar_url" text,
	"visibility" "visibility" DEFAULT 'members' NOT NULL,
	"role" "role" DEFAULT 'member' NOT NULL,
	"can_publish_directly" boolean DEFAULT false NOT NULL,
	"account_status" "account_status" DEFAULT 'active' NOT NULL,
	"guidelines_accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_username_format" CHECK ("profiles"."username" ~ '^[a-z0-9-]{3,30}$'),
	CONSTRAINT "profiles_skills_max" CHECK (cardinality("profiles"."skills") <= 10)
);
--> statement-breakpoint
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "announcement_jobs" ADD CONSTRAINT "announcement_jobs_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcement_jobs" ADD CONSTRAINT "announcement_jobs_destination_id_announcement_destinations_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."announcement_destinations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcement_jobs" ADD CONSTRAINT "announcement_jobs_posted_by_profiles_id_fk" FOREIGN KEY ("posted_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_profiles_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_reviews" ADD CONSTRAINT "event_reviews_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_reviews" ADD CONSTRAINT "event_reviews_reviewer_id_profiles_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_revisions" ADD CONSTRAINT "event_revisions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_revisions" ADD CONSTRAINT "event_revisions_author_id_profiles_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_revisions" ADD CONSTRAINT "event_revisions_reviewer_id_profiles_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_creator_id_profiles_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "announcement_jobs_idempotency_key" ON "announcement_jobs" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "announcement_jobs_status_created_idx" ON "announcement_jobs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "event_reviews_event_idx" ON "event_reviews" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_revisions_event_revision_key" ON "event_revisions" USING btree ("event_id","revision");--> statement-breakpoint
CREATE UNIQUE INDEX "event_revisions_one_pending_key" ON "event_revisions" USING btree ("event_id") WHERE "event_revisions"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "events_short_id_key" ON "events" USING btree ("short_id");--> statement-breakpoint
CREATE UNIQUE INDEX "events_slug_key" ON "events" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "events_status_starts_at_idx" ON "events" USING btree ("status","starts_at");--> statement-breakpoint
CREATE INDEX "events_status_created_at_idx" ON "events" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "events_canonical_url_idx" ON "events" USING btree ("canonical_url");--> statement-breakpoint
CREATE UNIQUE INDEX "profiles_username_key" ON "profiles" USING btree ("username");