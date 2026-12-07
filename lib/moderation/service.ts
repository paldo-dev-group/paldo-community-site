import { and, eq, inArray, ne, count } from "drizzle-orm";
import { writeAudit } from "@/lib/audit/log";
import { hasRole } from "@/lib/auth/roles";
import type { Profile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { eventReviews, eventRevisions, events, profiles } from "@/lib/db/schema";
import { enqueueAnnouncement, hasPostedNewEvent, skipPendingJobsForEvent } from "@/lib/announcements/service";
import { ConflictError, insertEvent, lockEvent, transitionEvent, type Tx } from "@/lib/events/service";
import type { ParsedEvent } from "@/lib/validation/event";

export type AnnouncementDecision = "announce_now" | "digest" | "none";

export type ModerationError =
  | "forbidden" | "not_found" | "wrong_status" | "self_approval"
  | "event_started" | "conflict" | "reason_required";

export type ModerationResult = { ok: true; jobsCreated: number } | { ok: false; error: ModerationError };

function isModerator(actor: Profile): boolean {
  return actor.accountStatus === "active" && hasRole(actor, "moderator");
}

/** Plan D8: you may approve your own submission only when no other moderator exists. */
async function blocksSelfApproval(tx: Tx, actor: Profile, authorId: string): Promise<boolean> {
  if (authorId !== actor.id) return false;
  const [{ others }] = await tx
    .select({ others: count() })
    .from(profiles)
    .where(and(ne(profiles.id, actor.id), eq(profiles.accountStatus, "active"), inArray(profiles.role, ["moderator", "admin"])));
  return others > 0;
}

async function run(fn: () => Promise<ModerationResult>): Promise<ModerationResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ConflictError) return { ok: false, error: "conflict" };
    throw e;
  }
}

function cleanReason(reason: string | undefined): string {
  return (reason ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, 500);
}

// ------------------------------------------------------------------ new events

export function approveEvent(
  actor: Profile,
  eventId: string,
  opts: { announcement: AnnouncementDecision; expectedUpdatedAt: Date; now?: Date },
): Promise<ModerationResult> {
  if (!isModerator(actor)) return Promise.resolve({ ok: false, error: "forbidden" });
  const now = opts.now ?? new Date();
  return run(() => db.transaction(async (tx): Promise<ModerationResult> => {
    const event = await lockEvent(tx, eventId);
    if (!event) return { ok: false, error: "not_found" };
    if (event.status !== "pending_review") return { ok: false, error: "wrong_status" };
    // Approve only what the moderator actually reviewed: the sharer may have edited it since.
    if (event.updatedAt.getTime() !== opts.expectedUpdatedAt.getTime()) return { ok: false, error: "conflict" };
    if (await blocksSelfApproval(tx, actor, event.creatorId)) return { ok: false, error: "self_approval" };
    if (event.startsAt.getTime() <= now.getTime()) return { ok: false, error: "event_started" };

    await transitionEvent(tx, event, "published", { actorId: actor.id, action: "event.approved", set: { publishedAt: now } });
    await tx.insert(eventReviews).values({
      eventId: event.id, reviewerId: actor.id, decision: "approved", announcementDecision: opts.announcement,
    });
    // Publication and its announcement job commit together or not at all.
    const jobsCreated = opts.announcement === "announce_now"
      ? await enqueueAnnouncement(tx, event, "new_event")
      : 0;
    return { ok: true, jobsCreated };
  }));
}

function review(decision: "changes_requested" | "rejected", to: "changes_requested" | "rejected", action: string) {
  return (actor: Profile, eventId: string, reason: string): Promise<ModerationResult> => {
    if (!isModerator(actor)) return Promise.resolve({ ok: false, error: "forbidden" });
    const text = cleanReason(reason);
    if (text.length < 3) return Promise.resolve({ ok: false, error: "reason_required" });
    return run(() => db.transaction(async (tx): Promise<ModerationResult> => {
      const event = await lockEvent(tx, eventId);
      if (!event) return { ok: false, error: "not_found" };
      if (event.status !== "pending_review") return { ok: false, error: "wrong_status" };
      await transitionEvent(tx, event, to, { actorId: actor.id, action, reason: text });
      await tx.insert(eventReviews).values({ eventId: event.id, reviewerId: actor.id, decision, reason: text });
      return { ok: true, jobsCreated: 0 };
    }));
  };
}

export const requestChanges = review("changes_requested", "changes_requested", "event.changes_requested");
export const rejectEvent = review("rejected", "rejected", "event.rejected");

// ----------------------------------------------------------- published events

export function unpublishEvent(actor: Profile, eventId: string, reason: string): Promise<ModerationResult> {
  if (!isModerator(actor)) return Promise.resolve({ ok: false, error: "forbidden" });
  const text = cleanReason(reason);
  if (text.length < 3) return Promise.resolve({ ok: false, error: "reason_required" });
  return run(() => db.transaction(async (tx): Promise<ModerationResult> => {
    const event = await lockEvent(tx, eventId);
    if (!event) return { ok: false, error: "not_found" };
    if (event.status !== "published") return { ok: false, error: "wrong_status" };
    await transitionEvent(tx, event, "unpublished", { actorId: actor.id, action: "event.unpublished", reason: text });
    await skipPendingJobsForEvent(tx, event.id, "event unpublished", actor.id);
    return { ok: true, jobsCreated: 0 };
  }));
}

/** Restoring never re-announces: the new-event key already exists, and none is created. */
export function restoreEvent(actor: Profile, eventId: string): Promise<ModerationResult> {
  if (!isModerator(actor)) return Promise.resolve({ ok: false, error: "forbidden" });
  return run(() => db.transaction(async (tx): Promise<ModerationResult> => {
    const event = await lockEvent(tx, eventId);
    if (!event) return { ok: false, error: "not_found" };
    if (event.status !== "unpublished") return { ok: false, error: "wrong_status" };
    await transitionEvent(tx, event, "published", { actorId: actor.id, action: "event.restored" });
    return { ok: true, jobsCreated: 0 };
  }));
}

/** The sharer or a moderator can mark a published event cancelled. */
export function cancelEvent(actor: Profile, eventId: string, reason?: string): Promise<ModerationResult> {
  if (actor.accountStatus !== "active") return Promise.resolve({ ok: false, error: "forbidden" });
  return run(() => db.transaction(async (tx): Promise<ModerationResult> => {
    const event = await lockEvent(tx, eventId);
    if (!event) return { ok: false, error: "not_found" };
    if (event.creatorId !== actor.id && !hasRole(actor, "moderator")) return { ok: false, error: "forbidden" };
    if (event.status !== "published") return { ok: false, error: "wrong_status" };
    const now = new Date();
    await transitionEvent(tx, event, "cancelled", {
      actorId: actor.id, action: "event.cancelled", reason: cleanReason(reason) || undefined, set: { cancelledAt: now },
    });
    await skipPendingJobsForEvent(tx, event.id, "event cancelled", actor.id);
    // Only worth telling the group if the original announcement actually went out.
    const jobsCreated = (await hasPostedNewEvent(tx, event.id))
      ? await enqueueAnnouncement(tx, event, "cancelled")
      : 0;
    return { ok: true, jobsCreated };
  }));
}

// ------------------------------------------------------------------ revisions

export function approveRevision(
  actor: Profile,
  revisionId: string,
  opts: { announcement: AnnouncementDecision; now?: Date },
): Promise<ModerationResult> {
  if (!isModerator(actor)) return Promise.resolve({ ok: false, error: "forbidden" });
  const now = opts.now ?? new Date();
  return run(() => db.transaction(async (tx): Promise<ModerationResult> => {
    // Lock order is always event first, then revision (same as editEvent), so the two can't deadlock.
    const [peek] = await tx.select({ eventId: eventRevisions.eventId }).from(eventRevisions).where(eq(eventRevisions.id, revisionId));
    if (!peek) return { ok: false, error: "not_found" };
    const event = await lockEvent(tx, peek.eventId);
    if (!event) return { ok: false, error: "not_found" };
    const [rev] = await tx.select().from(eventRevisions).where(eq(eventRevisions.id, revisionId)).for("update");
    if (!rev) return { ok: false, error: "not_found" };
    if (rev.status !== "pending") return { ok: false, error: "wrong_status" };
    if (event.status !== "published") return { ok: false, error: "wrong_status" };
    if (await blocksSelfApproval(tx, actor, rev.authorId)) return { ok: false, error: "self_approval" };

    const p = rev.proposedFields as {
      url: string; canonicalUrl: string; title: string; startsAt: string; endsAt: string | null;
      timezone: string; format: ParsedEvent["format"]; location: string | null; organizer?: string | null; note?: string | null;
    };
    const applied = {
      url: p.url, canonicalUrl: p.canonicalUrl, title: p.title, startsAt: new Date(p.startsAt),
      endsAt: p.endsAt ? new Date(p.endsAt) : null, timezone: p.timezone, format: p.format, location: p.location,
      ...(p.organizer !== undefined ? { organizer: p.organizer } : {}), // revisions made before the field existed leave it alone
      ...(p.note !== undefined ? { note: p.note } : {}),
    };
    // A new start time must still be in the future (same rule as approving a new event). Edits that keep the
    // start (a note or location fix on an event that already began) stay allowed.
    if (applied.startsAt.getTime() !== event.startsAt.getTime() && applied.startsAt.getTime() <= now.getTime()) {
      return { ok: false, error: "event_started" };
    }
    await tx.update(events).set({ ...applied, currentRevision: rev.revision, updatedAt: new Date() }).where(eq(events.id, event.id));
    await tx.update(eventRevisions).set({ status: "approved", reviewerId: actor.id, reviewedAt: new Date() }).where(eq(eventRevisions.id, rev.id));
    await writeAudit(tx, { actorId: actor.id, action: "event.revision_approved", entityType: "event_revision", entityId: rev.id, metadata: { event: event.id, revision: rev.revision } });

    // Updates get their own message and key; the original new-event announcement is never repeated.
    const jobsCreated = opts.announcement === "announce_now"
      ? await enqueueAnnouncement(tx, { ...event, ...applied }, "update", rev.revision)
      : 0;
    return { ok: true, jobsCreated };
  }));
}

export function rejectRevision(actor: Profile, revisionId: string, reason: string): Promise<ModerationResult> {
  if (!isModerator(actor)) return Promise.resolve({ ok: false, error: "forbidden" });
  const text = cleanReason(reason);
  if (text.length < 3) return Promise.resolve({ ok: false, error: "reason_required" });
  return run(() => db.transaction(async (tx): Promise<ModerationResult> => {
    const [rev] = await tx.select().from(eventRevisions).where(eq(eventRevisions.id, revisionId)).for("update");
    if (!rev) return { ok: false, error: "not_found" };
    if (rev.status !== "pending") return { ok: false, error: "wrong_status" };
    await tx.update(eventRevisions).set({ status: "rejected", reviewerId: actor.id, reason: text, reviewedAt: new Date() }).where(eq(eventRevisions.id, rev.id));
    await writeAudit(tx, { actorId: actor.id, action: "event.revision_rejected", entityType: "event_revision", entityId: rev.id, metadata: { event: rev.eventId } });
    return { ok: true, jobsCreated: 0 };
  }));
}

// --------------------------------------------------------------- direct publish

export type PublishDirectResult =
  | { ok: true; eventId: string; slug: string; jobsCreated: number }
  | { ok: false; error: "forbidden" };

/**
 * Moderators/admins, and members with the publish flag, skip review.
 * Flagged members cannot choose the announcement: approval-style announcing is always on, so the job
 * lands in the share queue where a moderator still decides whether to post or skip it.
 */
export async function publishEventDirectly(
  actor: Profile,
  input: ParsedEvent,
  opts: { announcement?: AnnouncementDecision; now?: Date } = {},
): Promise<PublishDirectResult> {
  const moderator = isModerator(actor);
  if (actor.accountStatus !== "active" || (!moderator && !actor.canPublishDirectly)) {
    return { ok: false, error: "forbidden" };
  }
  const now = opts.now ?? new Date();
  const decision: AnnouncementDecision = moderator
    ? (opts.announcement ?? "none")
    : "announce_now";

  return db.transaction(async (tx) => {
    const created = await insertEvent(tx, actor, input, "published", now);
    const jobsCreated = decision === "announce_now"
      ? await enqueueAnnouncement(tx, { id: created.id, slug: created.slug, ...input }, "new_event")
      : 0;
    return { ok: true as const, eventId: created.id, slug: created.slug, jobsCreated };
  });
}
