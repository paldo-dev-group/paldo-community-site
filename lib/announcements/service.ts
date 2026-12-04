import { and, asc, eq, inArray } from "drizzle-orm";
import { writeAudit } from "@/lib/audit/log";
import { hasRole } from "@/lib/auth/roles";
import type { Profile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { announcementDestinations, announcementJobs, events } from "@/lib/db/schema";
import type { EventRow, Tx } from "@/lib/events/service";
import { idempotencyKey } from "./keys";
import { buildMessage, whatsappShareUrl, type MessageType } from "./template";

/** Which destinations are active here: dev/staging/production never share destinations. */
export function currentEnvironment(): string {
  return process.env.APP_ENV ?? "development";
}

function appUrl(): string {
  const url = process.env.NEXT_PUBLIC_APP_URL;
  if (!url) throw new Error("NEXT_PUBLIC_APP_URL is not set");
  return url;
}

type JobKind = Exclude<MessageType, never>;

/**
 * Creates one pending job per enabled destination in this environment.
 * Safe to call twice: the unique idempotency key makes a repeat a no-op.
 * Call inside the same transaction that changes the event.
 */
export async function enqueueAnnouncement(
  tx: Tx,
  event: Pick<EventRow, "id" | "slug" | "title" | "startsAt" | "timezone" | "format" | "location" | "note">,
  type: JobKind,
  revision?: number,
): Promise<number> {
  const destinations = await tx
    .select({ id: announcementDestinations.id })
    .from(announcementDestinations)
    .where(and(eq(announcementDestinations.enabled, true), eq(announcementDestinations.environment, currentEnvironment())));

  const text = buildMessage(type, event, appUrl()); // snapshot: the text is fixed at enqueue time
  let created = 0;
  for (const d of destinations) {
    const rows = await tx
      .insert(announcementJobs)
      .values({
        eventId: event.id,
        destinationId: d.id,
        type,
        revision: type === "update" ? (revision ?? null) : null,
        idempotencyKey: idempotencyKey(type, event.id, d.id, revision),
        payloadText: text,
      })
      .onConflictDoNothing()
      .returning({ id: announcementJobs.id });
    created += rows.length;
  }
  return created;
}

/** Stale pending announcements (event cancelled/unpublished) are skipped, never posted. */
export async function skipPendingJobsForEvent(
  tx: Tx,
  eventId: string,
  reason: string,
  actorId: string | null,
): Promise<number> {
  const skipped = await tx
    .update(announcementJobs)
    .set({ status: "skipped", skipReason: reason, updatedAt: new Date() })
    .where(and(eq(announcementJobs.eventId, eventId), eq(announcementJobs.status, "pending")))
    .returning({ id: announcementJobs.id });
  for (const j of skipped) {
    await writeAudit(tx, { actorId, action: "announcement.auto_skipped", entityType: "announcement_job", entityId: j.id, metadata: { reason } });
  }
  return skipped.length;
}

export async function hasPostedNewEvent(tx: Tx, eventId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: announcementJobs.id })
    .from(announcementJobs)
    .where(and(eq(announcementJobs.eventId, eventId), eq(announcementJobs.type, "new_event"), eq(announcementJobs.status, "posted_manually")))
    .limit(1);
  return rows.length > 0;
}

// ------------------------------------------------------------ share queue

export type QueueJob = {
  id: string;
  type: "new_event" | "update" | "cancelled" | "digest";
  text: string;
  shareUrl: string;
  destinationLabel: string;
  eventTitle: string;
  eventStatus: EventRow["status"];
  createdAt: Date;
};

/** Pending jobs for moderators, oldest first. */
export async function listPendingJobs(actor: Profile): Promise<QueueJob[]> {
  if (actor.accountStatus !== "active" || !hasRole(actor, "moderator")) return [];
  const rows = await db
    .select({
      id: announcementJobs.id, type: announcementJobs.type, text: announcementJobs.payloadText,
      destinationLabel: announcementDestinations.label, eventTitle: events.title,
      eventStatus: events.status, createdAt: announcementJobs.createdAt,
    })
    .from(announcementJobs)
    .innerJoin(announcementDestinations, eq(announcementJobs.destinationId, announcementDestinations.id))
    .innerJoin(events, eq(announcementJobs.eventId, events.id))
    .where(eq(announcementJobs.status, "pending"))
    .orderBy(asc(announcementJobs.createdAt));
  return rows.map((r) => ({ ...r, shareUrl: whatsappShareUrl(r.text) }));
}

/** The pending new-event announcement for one event (shown right after approval). Moderators only. */
export async function getPendingNewEventJob(actor: Profile, eventId: string): Promise<QueueJob | null> {
  if (actor.accountStatus !== "active" || !hasRole(actor, "moderator")) return null;
  const [r] = await db
    .select({
      id: announcementJobs.id, type: announcementJobs.type, text: announcementJobs.payloadText,
      destinationLabel: announcementDestinations.label, eventTitle: events.title,
      eventStatus: events.status, createdAt: announcementJobs.createdAt,
    })
    .from(announcementJobs)
    .innerJoin(announcementDestinations, eq(announcementJobs.destinationId, announcementDestinations.id))
    .innerJoin(events, eq(announcementJobs.eventId, events.id))
    .where(and(eq(announcementJobs.eventId, eventId), eq(announcementJobs.type, "new_event"), eq(announcementJobs.status, "pending")))
    .limit(1);
  return r ? { ...r, shareUrl: whatsappShareUrl(r.text) } : null;
}

export type JobResult = { ok: true } | { ok: false; error: "forbidden" | "not_found" | "not_pending" };

async function resolveJob(
  actor: Profile,
  jobId: string,
  next: { status: "posted_manually" | "skipped"; skipReason?: string },
  auditAction: string,
): Promise<JobResult> {
  if (actor.accountStatus !== "active" || !hasRole(actor, "moderator")) return { ok: false, error: "forbidden" };
  return db.transaction(async (tx) => {
    const [job] = await tx.select().from(announcementJobs).where(eq(announcementJobs.id, jobId)).for("update");
    if (!job) return { ok: false as const, error: "not_found" as const };
    if (job.status !== "pending") return { ok: false as const, error: "not_pending" as const };
    await tx.update(announcementJobs).set({
      status: next.status,
      skipReason: next.skipReason ?? null,
      postedBy: next.status === "posted_manually" ? actor.id : null,
      postedAt: next.status === "posted_manually" ? new Date() : null,
      updatedAt: new Date(),
    }).where(and(eq(announcementJobs.id, jobId), inArray(announcementJobs.status, ["pending"])));
    await writeAudit(tx, { actorId: actor.id, action: auditAction, entityType: "announcement_job", entityId: jobId });
    return { ok: true as const };
  });
}

/** A moderator confirms they pasted/sent the message in WhatsApp. */
export function markJobPosted(actor: Profile, jobId: string): Promise<JobResult> {
  return resolveJob(actor, jobId, { status: "posted_manually" }, "announcement.posted_manually");
}

export function skipJob(actor: Profile, jobId: string, reason: string): Promise<JobResult> {
  return resolveJob(actor, jobId, { status: "skipped", skipReason: reason.slice(0, 200) }, "announcement.skipped");
}
