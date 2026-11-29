CREATE TABLE "cleanup_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"bucket" text,
	"path" text,
	"user_id" uuid,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cleanup_tasks_kind" CHECK ("cleanup_tasks"."kind" in ('storage', 'auth_user')),
	CONSTRAINT "cleanup_tasks_shape" CHECK (("cleanup_tasks"."kind" = 'storage' and "cleanup_tasks"."bucket" is not null and "cleanup_tasks"."path" is not null) or ("cleanup_tasks"."kind" = 'auth_user' and "cleanup_tasks"."user_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "cleanup_tasks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "cleanup_tasks_created_idx" ON "cleanup_tasks" USING btree ("created_at");