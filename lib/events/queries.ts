import { and, asc, desc, eq, gt, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  eventReviews, eventRevisions, events, profiles,
  announcementJobs,
} from "@/lib/db/schema";
import { DEFAULT_DURATION_HOURS } from "./present";
import { PUBLIC_STATUSES } from "./transitions";

export type EventRow = typeof events.$inferSelect;

// End of an event for upcoming/past purposes (matches present.eventEnd).
const endExpr = sql`coalesce(${events.endsAt}, ${events.startsAt} + make_interval(hours => ${sql.raw(String(DEFAULT_DURATION_HOURS))}))`;

function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export type PublicListParams = {
  when?: "upcoming" | "past";
  q?: string;
  format?: "online" | "in_person" | "hybrid";
  /** Upcoming only: also return cancelled events (calendar feeds need them to cancel a stale entry). */
  includeCancelled?: boolean;
  limit?: number;
  now?: Date;
};

export type PublicEvent = EventRow & { sharedBy: { username: string; displayName: string } | null };

/** Only published and cancelled events are ever public. Cancelled events never appear in "upcoming". */
export async function listPublicEvents(p: PublicListParams = {}): Promise<PublicEvent[]> {
  const now = p.now ?? new Date();
  const past = p.when === "past";
  // Dates compared against a SQL expression aren't encoded by drizzle: send an explicit timestamptz.
  const nowSql = sql`${now.toISOString()}::timestamptz`;
  const rows = await db
    .select({ e: events, username: profiles.username, displayName: profiles.displayName, accountStatus: profiles.accountStatus })
    .from(events)
    .innerJoin(profiles, eq(events.creatorId, profiles.id))
    .where(
      and(
        past || p.includeCancelled ? inArray(events.status, [...PUBLIC_STATUSES]) : eq(events.status, "published"),
        past ? lte(endExpr, nowSql) : gt(endExpr, nowSql),
        p.format ? eq(events.format, p.format) : undefined,
        p.q?.trim() ? ilike(events.title, `%${escapeLike(p.q.trim())}%`) : undefined,
      ),
    )
    .orderBy(past ? desc(events.startsAt) : asc(events.startsAt))
    .limit(p.limit ?? 30);
  return rows.map((r) => ({
    ...r.e,
    sharedBy: r.e.showAttribution && r.accountStatus === "active"
      ? { username: r.username, displayName: r.displayName } : null,
  }));
}

export type EventPageData = PublicEvent & { viewerCanSeeNonPublic: boolean };

/**
 * Public statuses are visible to everyone. Other statuses are visible only to the
 * sharer and moderators (so people can preview their own pending events).
 */
export async function getEventBySlug(
  slug: string,
  viewer: { id: string; role: "member" | "moderator" | "admin" } | null,
): Promise<EventPageData | null> {
  const [r] = await db
    .select({ e: events, username: profiles.username, displayName: profiles.displayName, accountStatus: profiles.accountStatus })
    .from(events)
    .innerJoin(profiles, eq(events.creatorId, profiles.id))
    .where(eq(events.slug, slug))
    .limit(1);
  if (!r) return null;
  const isPublic = (PUBLIC_STATUSES as readonly string[]).includes(r.e.status);
  const privileged = viewer && (viewer.id === r.e.creatorId || viewer.role !== "member");
  if (!isPublic && !privileged) return null;
  return {
    ...r.e,
    sharedBy: r.e.showAttribution && r.accountStatus === "active"
      ? { username: r.username, displayName: r.displayName } : null,
    viewerCanSeeNonPublic: !isPublic && Boolean(privileged),
  };
}

// ------------------------------------------------------------------ my events

export type MyEvent = EventRow & {
  feedback: { decision: string; reason: string | null } | null;
  pendingRevision: { id: string; revision: number } | null;
};

export async function listMyEvents(profileId: string): Promise<MyEvent[]> {
  const rows = await db.select().from(events).where(eq(events.creatorId, profileId)).orderBy(desc(events.createdAt)).limit(100);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const reviews = await db.select().from(eventReviews).where(inArray(eventReviews.eventId, ids)).orderBy(desc(eventReviews.reviewedAt));
  const revs = await db.select().from(eventRevisions).where(and(inArray(eventRevisions.eventId, ids), eq(eventRevisions.status, "pending")));
  return rows.map((r) => {
    const rv = reviews.find((x) => x.eventId === r.id && x.decision !== "approved");
    const pr = revs.find((x) => x.eventId === r.id);
    return {
      ...r,
      feedback: rv ? { decision: rv.decision, reason: rv.reason } : null,
      pendingRevision: pr ? { id: pr.id, revision: pr.revision } : null,
    };
  });
}

export async function getOwnEvent(profileId: string, eventId: string): Promise<EventRow | null> {
  const [r] = await db.select().from(events).where(and(eq(events.id, eventId), eq(events.creatorId, profileId))).limit(1);
  return r ?? null;
}

// ------------------------------------------------------------------ moderation

export type ReviewItem = EventRow & { sharer: string };
export async function listPendingReview(): Promise<ReviewItem[]> {
  const rows = await db
    .select({ e: events, sharer: profiles.displayName })
    .from(events).innerJoin(profiles, eq(events.creatorId, profiles.id))
    .where(eq(events.status, "pending_review")).orderBy(asc(events.createdAt)).limit(100);
  return rows.map((r) => ({ ...r.e, sharer: r.sharer }));
}

export type RevisionItem = {
  id: string; revision: number; proposed: Record<string, unknown>;
  event: EventRow; author: string; createdAt: Date;
};
export async function listPendingRevisions(): Promise<RevisionItem[]> {
  const rows = await db
    .select({ rev: eventRevisions, e: events, author: profiles.displayName })
    .from(eventRevisions)
    .innerJoin(events, eq(eventRevisions.eventId, events.id))
    .innerJoin(profiles, eq(eventRevisions.authorId, profiles.id))
    .where(eq(eventRevisions.status, "pending")).orderBy(asc(eventRevisions.createdAt)).limit(100);
  return rows.map((r) => ({
    id: r.rev.id, revision: r.rev.revision, proposed: r.rev.proposedFields as Record<string, unknown>,
    event: r.e, author: r.author, createdAt: r.rev.createdAt,
  }));
}

/** Published/unpublished events a moderator may take down, restore, or cancel. */
export async function listManageableEvents(): Promise<EventRow[]> {
  return db.select().from(events)
    .where(or(eq(events.status, "published"), eq(events.status, "unpublished")))
    .orderBy(desc(events.startsAt)).limit(100);
}

export async function pendingJobCount(): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(announcementJobs).where(eq(announcementJobs.status, "pending"));
  return r.n;
}

export async function pendingReviewCount(): Promise<number> {
  const [a] = await db.select({ n: sql<number>`count(*)::int` }).from(events).where(eq(events.status, "pending_review"));
  const [b] = await db.select({ n: sql<number>`count(*)::int` }).from(eventRevisions).where(eq(eventRevisions.status, "pending"));
  return a.n + b.n;
}
