import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  primaryKey,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ---------- Enums ----------

export const roleEnum = pgEnum("role", ["member", "moderator", "admin"]);
export const visibilityEnum = pgEnum("visibility", ["members", "public"]);
/** The member's role for the Paldo Gang directory (not the permission role). Keep in sync with PROFESSION_OPTIONS. */
export const professionEnum = pgEnum("profession", ["developer", "designer", "data_engineer", "cybersecurity", "devops", "cloud_engineer", "other"]);
export const accountStatusEnum = pgEnum("account_status", [
  "active",
  "suspended",
  "deleted",
]);
export const eventFormatEnum = pgEnum("event_format", [
  "online",
  "in_person",
  "hybrid",
]);
export const eventStatusEnum = pgEnum("event_status", [
  "pending_review",
  "changes_requested",
  "withdrawn",
  "rejected",
  "expired",
  "published",
  "unpublished",
  "cancelled",
]);
export const revisionStatusEnum = pgEnum("revision_status", [
  "pending",
  "approved",
  "rejected",
]);
export const reviewDecisionEnum = pgEnum("review_decision", [
  "approved",
  "changes_requested",
  "rejected",
]);
export const announcementDecisionEnum = pgEnum("announcement_decision", [
  "announce_now",
  "digest",
  "none",
]);
export const jobTypeEnum = pgEnum("announcement_job_type", [
  "new_event",
  "update",
  "cancelled",
  "digest",
]);
export const socialPlatformEnum = pgEnum("social_platform", [
  "github", "gitlab", "linkedin", "x", "facebook", "instagram", "threads", "bluesky",
  "youtube", "tiktok", "devto", "medium", "hashnode", "stackoverflow", "dribbble",
  "behance", "discord", "website",
]);
export const attendanceStatusEnum = pgEnum("attendance_status", ["going", "not_going"]);
export const contentStatusEnum = pgEnum("content_status", ["visible", "hidden", "deleted"]);
export const reportEntityEnum = pgEnum("report_entity_type", ["event", "recap_post", "recap_photo", "profile"]);
export const reportReasonEnum = pgEnum("report_reason", ["spam", "inappropriate", "i_am_in_this_photo", "other"]);
export const reportStatusEnum = pgEnum("report_status", ["open", "actioned", "dismissed"]);
export const jobStatusEnum = pgEnum("announcement_job_status", [
  "pending",
  "posted_manually",
  "skipped",
]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
};

// ---------- profiles ----------
// id = Supabase auth user id. The FK to auth.users is added in a custom
// migration because drizzle does not model the auth schema.

export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey(),
    username: text("username").notNull(),
    displayName: text("display_name").notNull(),
    headline: text("headline"),
    bio: text("bio"),
    location: text("location"),
    skills: text("skills").array().notNull().default(sql`'{}'::text[]`),
    openTo: text("open_to").array().notNull().default(sql`'{}'::text[]`),
    avatarPath: text("avatar_path"),
    oauthAvatarUrl: text("oauth_avatar_url"),
    visibility: visibilityEnum("visibility").notNull().default("members"),
    profession: professionEnum("profession"),
    listedInDirectory: boolean("listed_in_directory").notNull().default(true),
    role: roleEnum("role").notNull().default("member"),
    canPublishDirectly: boolean("can_publish_directly").notNull().default(false),
    accountStatus: accountStatusEnum("account_status")
      .notNull()
      .default("active"),
    guidelinesAcceptedAt: timestamp("guidelines_accepted_at", {
      withTimezone: true,
    }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("profiles_username_key").on(t.username),
    check(
      "profiles_username_format",
      sql`${t.username} ~ '^[a-z0-9-]{3,30}$'`,
    ),
    check("profiles_skills_max", sql`cardinality(${t.skills}) <= 10`),
  ],
).enableRLS();

// ---------- events ----------

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shortId: text("short_id").notNull(),
    slug: text("slug").notNull(),
    creatorId: uuid("creator_id")
      .notNull()
      .references(() => profiles.id),
    url: text("url").notNull(),
    canonicalUrl: text("canonical_url").notNull(),
    title: text("title").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    timezone: text("timezone").notNull().default("Asia/Manila"),
    format: eventFormatEnum("format"),
    location: text("location"),
    organizer: text("organizer"), // who hosts the event, as named on its page (not the member who shared it)
    note: text("note"),
    // Cover image: processed WebP files in the public `event-covers` bucket. All three are set together, or none.
    coverPath: text("cover_path"),
    coverThumbPath: text("cover_thumb_path"),
    coverOrigin: text("cover_origin"), // 'link' = copied from the event page, 'upload' = uploaded by a member
    isPaldoOrganized: boolean("is_paldo_organized").notNull().default(false),
    status: eventStatusEnum("status").notNull().default("pending_review"),
    showAttribution: boolean("show_attribution").notNull().default(true),
    announceRequested: boolean("announce_requested").notNull().default(true),
    currentRevision: integer("current_revision").notNull().default(1),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("events_short_id_key").on(t.shortId),
    uniqueIndex("events_slug_key").on(t.slug),
    index("events_status_starts_at_idx").on(t.status, t.startsAt),
    index("events_status_created_at_idx").on(t.status, t.createdAt),
    index("events_canonical_url_idx").on(t.canonicalUrl),
    check("events_ends_after_start", sql`${t.endsAt} is null or ${t.endsAt} >= ${t.startsAt}`),
    check("events_url_https", sql`${t.url} like 'https://%'`),
    check("events_title_len", sql`char_length(${t.title}) between 1 and 120`),
    check("events_note_len", sql`${t.note} is null or char_length(${t.note}) <= 280`),
    check("events_location_len", sql`${t.location} is null or char_length(${t.location}) <= 120`),
    check("events_organizer_len", sql`${t.organizer} is null or char_length(${t.organizer}) <= 80`),
    check(
      "events_cover_all_or_none",
      sql`(${t.coverPath} is null and ${t.coverThumbPath} is null and ${t.coverOrigin} is null) or (${t.coverPath} is not null and ${t.coverThumbPath} is not null and ${t.coverOrigin} is not null and ${t.coverOrigin} in ('link', 'upload'))`,
    ),
  ],
).enableRLS();

// ---------- event_revisions (pending edits of published events) ----------

export const eventRevisions = pgTable(
  "event_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    proposedFields: jsonb("proposed_fields").notNull(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => profiles.id),
    status: revisionStatusEnum("status").notNull().default("pending"),
    reviewerId: uuid("reviewer_id").references(() => profiles.id),
    reason: text("reason"),
    createdAt: timestamps.createdAt,
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("event_revisions_event_revision_key").on(t.eventId, t.revision),
    // At most one pending revision per event.
    uniqueIndex("event_revisions_one_pending_key")
      .on(t.eventId)
      .where(sql`${t.status} = 'pending'`),
  ],
).enableRLS();

// ---------- event_reviews (moderator decisions) ----------

export const eventReviews = pgTable(
  "event_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    reviewerId: uuid("reviewer_id")
      .notNull()
      .references(() => profiles.id),
    decision: reviewDecisionEnum("decision").notNull(),
    reason: text("reason"),
    announcementDecision: announcementDecisionEnum("announcement_decision"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("event_reviews_event_idx").on(t.eventId)],
).enableRLS();

// ---------- announcements ----------

export const announcementDestinations = pgTable("announcement_destinations", {
  id: uuid("id").primaryKey().defaultRandom(),
  label: text("label").notNull(),
  provider: text("provider").notNull().default("manual"),
  providerGroupRef: text("provider_group_ref"),
  enabled: boolean("enabled").notNull().default(true),
  environment: text("environment").notNull().default("development"),
  ...timestamps,
}).enableRLS();

export const announcementJobs = pgTable(
  "announcement_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    destinationId: uuid("destination_id")
      .notNull()
      .references(() => announcementDestinations.id),
    type: jobTypeEnum("type").notNull(),
    revision: integer("revision"),
    idempotencyKey: text("idempotency_key").notNull(),
    payloadText: text("payload_text").notNull(),
    status: jobStatusEnum("status").notNull().default("pending"),
    postedBy: uuid("posted_by").references(() => profiles.id),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    skipReason: text("skip_reason"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("announcement_jobs_idempotency_key").on(t.idempotencyKey),
    index("announcement_jobs_status_created_idx").on(t.status, t.createdAt),
  ],
).enableRLS();

// ---------- audit log ----------

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id").references(() => profiles.id),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    metadata: jsonb("metadata").notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamps.createdAt,
  },
  (t) => [index("audit_logs_entity_idx").on(t.entityType, t.entityId)],
).enableRLS();

// ---------- outbound click counts (aggregate only, no per-user tracking) ----------

export const eventLinkClicks = pgTable(
  "event_link_clicks",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.day] })],
).enableRLS();

// ---------- deferred cleanup (files and sign-in accounts that must go after a deletion commits) ----------

export const cleanupTasks = pgTable(
  "cleanup_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(), // "storage" | "auth_user"
    bucket: text("bucket"),
    path: text("path"),
    userId: uuid("user_id"), // the sign-in account to remove (no FK: it lives in auth.users)
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    check("cleanup_tasks_kind", sql`${t.kind} in ('storage', 'auth_user')`),
    check("cleanup_tasks_shape", sql`(${t.kind} = 'storage' and ${t.bucket} is not null and ${t.path} is not null) or (${t.kind} = 'auth_user' and ${t.userId} is not null)`),
    index("cleanup_tasks_created_idx").on(t.createdAt),
  ],
).enableRLS();

// ---------- per-member rate limits (fixed windows; no IP addresses stored) ----------

export const rateLimits = pgTable(
  "rate_limits",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.action, t.windowStart] }), index("rate_limits_window_idx").on(t.windowStart)],
).enableRLS();

// ---------- profile social links ----------

export const profileSocialLinks = pgTable(
  "profile_social_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    platform: socialPlatformEnum("platform").notNull(),
    url: text("url").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    uniqueIndex("profile_social_links_profile_url_key").on(t.profileId, t.url),
    index("profile_social_links_profile_idx").on(t.profileId, t.sortOrder),
    check("profile_social_links_https", sql`${t.url} like 'https://%'`),
    check("profile_social_links_url_len", sql`char_length(${t.url}) <= 300`),
  ],
).enableRLS();

// ---------- attendance (Going / Not going) ----------

export const eventAttendance = pgTable(
  "event_attendance",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    status: attendanceStatusEnum("status").notNull(),
    updatedAt: timestamps.updatedAt,
  },
  (t) => [
    primaryKey({ columns: [t.eventId, t.profileId] }),
    index("event_attendance_event_status_idx").on(t.eventId, t.status),
    index("event_attendance_profile_idx").on(t.profileId),
  ],
).enableRLS();

// ---------- recaps (post-event write-ups with photos) ----------

export const recapPosts = pgTable(
  "recap_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    bodyMd: text("body_md"),
    status: contentStatusEnum("status").notNull().default("visible"),
    ...timestamps,
  },
  (t) => [
    index("recap_posts_event_created_idx").on(t.eventId, t.createdAt),
    index("recap_posts_author_idx").on(t.authorId),
    check("recap_posts_body_len", sql`${t.bodyMd} is null or char_length(${t.bodyMd}) <= 2000`),
  ],
).enableRLS();

export const recapPhotos = pgTable(
  "recap_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => recapPosts.id, { onDelete: "cascade" }),
    storagePath: text("storage_path").notNull(),
    thumbPath: text("thumb_path").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    altText: text("alt_text"),
    status: contentStatusEnum("status").notNull().default("visible"),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    index("recap_photos_post_idx").on(t.postId, t.createdAt),
    check("recap_photos_alt_len", sql`${t.altText} is null or char_length(${t.altText}) <= 200`),
  ],
).enableRLS();

// ---------- reports (members flag content; moderators decide) ----------

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    entityType: reportEntityEnum("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    reason: reportReasonEnum("reason").notNull(),
    details: text("details"),
    status: reportStatusEnum("status").notNull().default("open"),
    handledBy: uuid("handled_by").references(() => profiles.id),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    index("reports_status_created_idx").on(t.status, t.createdAt),
    // One open report per member per item: repeated clicks can't flood the queue.
    uniqueIndex("reports_one_open_per_reporter_key")
      .on(t.reporterId, t.entityType, t.entityId)
      .where(sql`${t.status} = 'open'`),
    check("reports_details_len", sql`${t.details} is null or char_length(${t.details}) <= 500`),
  ],
).enableRLS();
