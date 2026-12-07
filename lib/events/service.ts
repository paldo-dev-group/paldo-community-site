import { checkRateLimit } from "@/lib/rate-limit";
import { lockActiveProfile, shareLockKey } from "@/lib/accounts/lock";
import { and, count, eq, gte, inArray, lte, max, ne, notInArray, or, sql } from "drizzle-orm";
import { enqueueCleanup, type CleanupTask } from "@/lib/accounts/cleanup";
import { writeAudit } from "@/lib/audit/log";
import { hasRole } from "@/lib/auth/roles";
import type { Profile } from "@/lib/auth/session";
import { db, type Db } from "@/lib/db/client";
import { pgErrorCode } from "@/lib/db/errors";
import { eventRevisions, events } from "@/lib/db/schema";
import { COVER_BUCKET } from "@/lib/media/cover";
import type { ParsedEvent } from "@/lib/validation/event";
import { SIMILAR_TITLE_THRESHOLD, titleSimilarity } from "./duplicates";
import { buildSlug, newShortId } from "./slug";
import {
  assertTransition,
  changedMaterialFields,
  type EventStatus,
} from "./transitions";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Executor = Db | Tx;
export type EventRow = typeof events.$inferSelect;

export const LIMITS = { maxPending: 3, maxPerDay: 5 } as const;
const HOUR = 3_600_000;
const INACTIVE_FOR_DUPLICATES: EventStatus[] = ["rejected", "withdrawn", "expired"];

export class ConflictError extends Error {}

function isActive(actor: Profile): boolean {
  return actor.accountStatus === "active";
}

// ---------------------------------------------------------------- duplicates

export type DuplicateMatch = {
  eventId: string;
  slug: string;
  title: string;
  status: EventStatus;
  reason: "same_link" | "similar_title_and_date";
};

export async function findDuplicates(
  ex: Executor,
  q: { canonicalUrl: string; title: string; startsAt: Date; excludeEventId?: string },
): Promise<DuplicateMatch[]> {
  const lo = new Date(q.startsAt.getTime() - 36 * HOUR);
  const hi = new Date(q.startsAt.getTime() + 36 * HOUR);
  const rows = await ex
    .select({
      id: events.id, slug: events.slug, title: events.title,
      status: events.status, canonicalUrl: events.canonicalUrl,
    })
    .from(events)
    .where(
      and(
        notInArray(events.status, INACTIVE_FOR_DUPLICATES),
        q.excludeEventId ? ne(events.id, q.excludeEventId) : undefined,
        or(
          eq(events.canonicalUrl, q.canonicalUrl),
          and(gte(events.startsAt, lo), lte(events.startsAt, hi)),
        ),
      ),
    )
    .limit(50);

  const matches: DuplicateMatch[] = [];
  for (const r of rows) {
    if (r.canonicalUrl === q.canonicalUrl) {
      matches.push({ eventId: r.id, slug: r.slug, title: r.title, status: r.status, reason: "same_link" });
    } else if (titleSimilarity(r.title, q.title) >= SIMILAR_TITLE_THRESHOLD) {
      matches.push({ eventId: r.id, slug: r.slug, title: r.title, status: r.status, reason: "similar_title_and_date" });
    }
  }
  return matches;
}

// ------------------------------------------------------------------ lifecycle

/**
 * The only way to change an event's status. Validates the transition, updates
 * with an optimistic status check (so concurrent changes can't both win), and audits.
 * Must be called inside a transaction. Used by moderation too.
 */
export async function transitionEvent(
  tx: Tx,
  event: Pick<EventRow, "id" | "status">,
  to: EventStatus,
  opts: {
    actorId: string | null;
    action: string;
    reason?: string;
    set?: Partial<typeof events.$inferInsert>;
  },
): Promise<void> {
  assertTransition(event.status, to);
  // An event that will never be published (withdrawn, rejected, expired) gives up its cover: the columns are
  // cleared here and the two files are queued for deletion in the same transaction.
  const dropped: CleanupTask[] = [];
  let noCover: Partial<typeof events.$inferInsert> = {};
  if (to === "withdrawn" || to === "rejected" || to === "expired") {
    const [c] = await tx.select({ p: events.coverPath, t: events.coverThumbPath }).from(events).where(eq(events.id, event.id));
    if (c?.p && c?.t) {
      dropped.push({ kind: "storage", bucket: COVER_BUCKET, path: c.p }, { kind: "storage", bucket: COVER_BUCKET, path: c.t });
      noCover = { coverPath: null, coverThumbPath: null, coverOrigin: null };
    }
  }
  const updated = await tx
    .update(events)
    .set({ ...opts.set, ...noCover, status: to, updatedAt: new Date() })
    .where(and(eq(events.id, event.id), eq(events.status, event.status)))
    .returning({ id: events.id });
  if (updated.length === 0) throw new ConflictError();
  await enqueueCleanup(tx, dropped);
  await writeAudit(tx, {
    actorId: opts.actorId,
    action: opts.action,
    entityType: "event",
    entityId: event.id,
    metadata: { from: event.status, to, ...(opts.reason ? { reason: opts.reason } : {}) },
  });
}

export async function lockEvent(tx: Tx, id: string): Promise<EventRow | undefined> {
  const [row] = await tx.select().from(events).where(eq(events.id, id)).for("update");
  return row;
}

// ----------------------------------------------------------------------- share

/** Inserts an event with a fresh unique short id/slug. Call inside a transaction. */
export async function insertEvent(
  tx: Tx,
  actor: Profile,
  input: ParsedEvent,
  status: "pending_review" | "published",
  now: Date = new Date(),
): Promise<{ id: string; slug: string }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const shortId = newShortId();
    const slug = buildSlug(input.title, shortId);
    const [row] = await tx
      .insert(events)
      .values({
        shortId, slug, creatorId: actor.id,
        url: input.url, canonicalUrl: input.canonicalUrl, title: input.title,
        startsAt: input.startsAt, endsAt: input.endsAt, timezone: input.timezone,
        format: input.format, location: input.location, organizer: input.organizer, note: input.note,
        showAttribution: input.showAttribution, announceRequested: input.announceRequested,
        status, publishedAt: status === "published" ? now : null,
      })
      .onConflictDoNothing()
      .returning({ id: events.id, slug: events.slug });
    if (!row) continue; // short id / slug collision: try another id
    await writeAudit(tx, {
      actorId: actor.id,
      action: status === "published" ? "event.published_directly" : "event.shared",
      entityType: "event",
      entityId: row.id,
    });
    return row;
  }
  throw new Error("Could not allocate a unique event slug");
}


export type ShareEventResult =
  | { ok: true; eventId: string; slug: string; duplicates: DuplicateMatch[] }
  | { ok: false; error: "forbidden" | "pending_limit" | "daily_limit" | "rate_limited" };

/** New shares always start as pending_review. Publishing is a moderation action. */
export async function shareEvent(
  actor: Profile,
  input: ParsedEvent,
  now: Date = new Date(),
): Promise<ShareEventResult> {
  if (!isActive(actor)) return { ok: false, error: "forbidden" };
  if (!(await checkRateLimit(actor.id, "shareEvent")).ok) return { ok: false, error: "rate_limited" };

  return db.transaction(async (tx) => {
    // Serialize one member's shares so the limits below can't be raced past.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${shareLockKey(actor.id)}))`);
    if (!(await lockActiveProfile(tx, actor.id))) return { ok: false as const, error: "forbidden" as const };

    const [{ pending }] = await tx
      .select({ pending: count() })
      .from(events)
      .where(and(eq(events.creatorId, actor.id), inArray(events.status, ["pending_review", "changes_requested"])));
    if (pending >= LIMITS.maxPending) return { ok: false as const, error: "pending_limit" as const };

    const [{ recent }] = await tx
      .select({ recent: count() })
      .from(events)
      .where(and(eq(events.creatorId, actor.id), gte(events.createdAt, new Date(now.getTime() - 24 * HOUR))));
    if (recent >= LIMITS.maxPerDay) return { ok: false as const, error: "daily_limit" as const };

    const duplicates = await findDuplicates(tx, input);

    const created = await insertEvent(tx, actor, input, "pending_review");
    return { ok: true as const, eventId: created.id, slug: created.slug, duplicates };
  });
}

// -------------------------------------------------------------------- withdraw

export type SimpleResult =
  | { ok: true }
  | { ok: false; error: "not_found" | "forbidden" | "wrong_status" | "conflict" | "rate_limited" };

export async function withdrawEvent(actor: Profile, eventId: string): Promise<SimpleResult> {
  if (!isActive(actor)) return { ok: false, error: "forbidden" };
  if (!(await checkRateLimit(actor.id, "eventEdit")).ok) return { ok: false, error: "rate_limited" };
  try {
    return await db.transaction(async (tx) => {
      const event = await lockEvent(tx, eventId);
      if (!event) return { ok: false as const, error: "not_found" as const };
      if (event.creatorId !== actor.id) return { ok: false as const, error: "forbidden" as const };
      if (!(await lockActiveProfile(tx, actor.id))) return { ok: false as const, error: "forbidden" as const };
      if (event.status !== "pending_review") return { ok: false as const, error: "wrong_status" as const };
      await transitionEvent(tx, event, "withdrawn", { actorId: actor.id, action: "event.withdrawn" });
      return { ok: true as const };
    });
  } catch (e) {
    if (e instanceof ConflictError) return { ok: false, error: "conflict" };
    throw e;
  }
}

// ------------------------------------------------------------------------ edit

export type EditEventResult =
  | { ok: true; outcome: "updated" | "resubmitted" | "revision_created"; duplicates: DuplicateMatch[] }
  | { ok: false; error: "not_found" | "forbidden" | "not_editable" | "start_in_past" | "revision_pending" | "conflict" | "rate_limited" };

function fieldsOf(e: ParsedEvent) {
  return {
    url: e.url, canonicalUrl: e.canonicalUrl, title: e.title, startsAt: e.startsAt,
    endsAt: e.endsAt, timezone: e.timezone, format: e.format, location: e.location, organizer: e.organizer,
    note: e.note, showAttribution: e.showAttribution, announceRequested: e.announceRequested,
  };
}

/**
 * Edit rules (plan §6.4):
 * - pending_review / changes_requested: owner edits directly; changes_requested is resubmitted.
 * - published: moderators and members with the publish flag edit directly; everyone else's
 *   changes to material fields become a pending revision while the live version stays unchanged.
 */
export async function editEvent(
  actor: Profile,
  eventId: string,
  input: ParsedEvent,
  now: Date = new Date(),
): Promise<EditEventResult> {
  if (!isActive(actor)) return { ok: false, error: "forbidden" };
  if (!(await checkRateLimit(actor.id, "eventEdit")).ok) return { ok: false, error: "rate_limited" };

  try {
    return await db.transaction(async (tx): Promise<EditEventResult> => {
      const event = await lockEvent(tx, eventId);
      if (!event) return { ok: false, error: "not_found" };

      const isOwner = event.creatorId === actor.id;
      const isModerator = hasRole(actor, "moderator");
      if (!isOwner && !isModerator) return { ok: false, error: "forbidden" };
      if (!(await lockActiveProfile(tx, actor.id))) return { ok: false, error: "forbidden" };

      const changed = changedMaterialFields(event, input);
      if (changed.includes("startsAt") && input.startsAt.getTime() <= now.getTime()) {
        return { ok: false, error: "start_in_past" };
      }
      const duplicates = await findDuplicates(tx, { ...input, excludeEventId: event.id });

      // Unpublished-stage edits: owner only.
      if (event.status === "pending_review" || event.status === "changes_requested") {
        if (!isOwner) return { ok: false, error: "forbidden" };
        await tx.update(events).set({ ...fieldsOf(input), updatedAt: new Date() }).where(eq(events.id, event.id));
        await writeAudit(tx, { actorId: actor.id, action: "event.edited", entityType: "event", entityId: event.id, metadata: { fields: changed.join(",") } });
        if (event.status === "changes_requested") {
          await transitionEvent(tx, event, "pending_review", { actorId: actor.id, action: "event.resubmitted" });
          return { ok: true, outcome: "resubmitted", duplicates };
        }
        return { ok: true, outcome: "updated", duplicates };
      }

      if (event.status !== "published") return { ok: false, error: "not_editable" };

      const direct = isModerator || (isOwner && actor.canPublishDirectly);
      if (direct) {
        // A direct edit supersedes any waiting member edit, so it can't overwrite this one later.
        const superseded = changed.length === 0 ? [] : await tx
          .update(eventRevisions)
          .set({ status: "rejected", reviewerId: actor.id, reason: "Superseded by a direct edit", reviewedAt: new Date() })
          .where(and(eq(eventRevisions.eventId, event.id), eq(eventRevisions.status, "pending")))
          .returning({ id: eventRevisions.id });
        for (const r of superseded) {
          await writeAudit(tx, { actorId: actor.id, action: "event.revision_superseded", entityType: "event_revision", entityId: r.id, metadata: { event: event.id } });
        }
        // Someone else editing doesn't change the sharer's own preferences.
        const { showAttribution, announceRequested, ...reviewed } = fieldsOf(input);
        await tx.update(events).set({
          ...reviewed,
          ...(isOwner ? { showAttribution, announceRequested } : {}),
          currentRevision: changed.length ? event.currentRevision + 1 : event.currentRevision,
          updatedAt: new Date(),
        }).where(eq(events.id, event.id));
        await writeAudit(tx, { actorId: actor.id, action: "event.edited", entityType: "event", entityId: event.id, metadata: { fields: changed.join(",") } });
        return { ok: true, outcome: "updated", duplicates };
      }

      // Member without publish rights: only attribution/announce preferences apply now.
      // Everything reviewed (including the note) waits for a moderator.
      const preferences = { showAttribution: input.showAttribution, announceRequested: input.announceRequested };
      if (changed.length === 0) {
        await tx.update(events).set({ ...preferences, updatedAt: new Date() }).where(eq(events.id, event.id));
        await writeAudit(tx, { actorId: actor.id, action: "event.edited", entityType: "event", entityId: event.id, metadata: { fields: "preferences" } });
        return { ok: true, outcome: "updated", duplicates };
      }

      // Check first: a refused edit must not leave anything written behind.
      const [pending] = await tx
        .select({ id: eventRevisions.id })
        .from(eventRevisions)
        .where(and(eq(eventRevisions.eventId, event.id), eq(eventRevisions.status, "pending")))
        .limit(1);
      if (pending) return { ok: false, error: "revision_pending" };
      await tx.update(events).set({ ...preferences, updatedAt: new Date() }).where(eq(events.id, event.id));

      // Numbers only ever go up, even past rejected revisions (they keep their number).
      const [{ highest }] = await tx
        .select({ highest: max(eventRevisions.revision) })
        .from(eventRevisions)
        .where(eq(eventRevisions.eventId, event.id));
      const nextRevision = Math.max(event.currentRevision, highest ?? 0) + 1;

      const [revision] = await tx.insert(eventRevisions).values({
        eventId: event.id,
        revision: nextRevision,
        authorId: actor.id,
        proposedFields: {
          url: input.url, canonicalUrl: input.canonicalUrl, title: input.title,
          startsAt: input.startsAt.toISOString(), endsAt: input.endsAt?.toISOString() ?? null,
          timezone: input.timezone, format: input.format, location: input.location, organizer: input.organizer, note: input.note,
        },
      }).returning({ id: eventRevisions.id });
      await writeAudit(tx, { actorId: actor.id, action: "event.revision_requested", entityType: "event_revision", entityId: revision.id, metadata: { event: event.id, fields: changed.join(",") } });
      return { ok: true, outcome: "revision_created", duplicates };
    });
  } catch (e) {
    if (e instanceof ConflictError) return { ok: false, error: "conflict" };
    if (pgErrorCode(e) === "23505") return { ok: false, error: "revision_pending" };
    throw e;
  }
}

// ---------------------------------------------------------------------- expire

/** Pending submissions whose start time has passed become `expired` (plan §6.3). */
export async function expirePendingEvents(now: Date = new Date()): Promise<number> {
  return db.transaction(async (tx) => {
    const due = await tx
      .select({ id: events.id, status: events.status })
      .from(events)
      .where(and(eq(events.status, "pending_review"), lte(events.startsAt, now)))
      .for("update", { skipLocked: true });
    for (const e of due) {
      await transitionEvent(tx, e, "expired", { actorId: null, action: "event.expired" });
    }
    return due.length;
  });
}
