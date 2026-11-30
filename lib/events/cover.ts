import { randomUUID } from "node:crypto";
import { enqueueCleanup, runCleanupTasks, type CleanupTask } from "@/lib/accounts/cleanup";
import { lockActiveProfile } from "@/lib/accounts/lock";
import { writeAudit } from "@/lib/audit/log";
import { hasRole } from "@/lib/auth/roles";
import type { Profile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { events } from "@/lib/db/schema";
import { COVER_BUCKET } from "@/lib/media/cover";
import { checkRateLimit } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { eq } from "drizzle-orm";
import type { CoverInput } from "./cover-input";
import { lockEvent, type EventRow } from "./service";

export type CoverOrigin = "link" | "upload";
export type CoverFiles = { large: Buffer; thumb: Buffer };
export type CoverError = "not_found" | "forbidden" | "not_editable" | "rate_limited";
export type SetCoverResult = { ok: true } | { ok: false; error: CoverError | "storage_failed" };
export type RemoveCoverResult = { ok: true } | { ok: false; error: CoverError };

/**
 * Who may change a cover (design call 4): the owner while the event is still waiting for review or has changes
 * requested (and, with the publish-directly flag, while it is live); moderators while it is live or waiting. Nobody once it is withdrawn, rejected,
 * expired, or cancelled (those events have no cover).
 */
function permission(actor: Profile, event: Pick<EventRow, "creatorId" | "status">, removing = false): CoverError | null {
  if (actor.accountStatus !== "active") return "forbidden";
  const waiting = event.status === "pending_review" || event.status === "changes_requested";
  // A moderator can always take a cover down: cancelled and unpublished events can still have a reachable file.
  if (hasRole(actor, "moderator")) return removing || waiting || event.status === "published" ? null : "not_editable";
  if (event.creatorId !== actor.id) return "forbidden";
  // Members with the publish-directly flag edit their live events without review (plan 6.4), covers included.
  return waiting || (event.status === "published" && actor.canPublishDirectly) ? null : "not_editable";
}

const storageTask = (path: string): CleanupTask => ({ kind: "storage", bucket: COVER_BUCKET, path });

/** Deletes queued files right after a change, so a removed cover is not still served from the public bucket. Failures stay queued. */
async function flushCleanup(): Promise<void> {
  try {
    await runCleanupTasks(50);
  } catch {
    // The tasks remain in the queue for the admin "Run cleanup now" button.
  }
}

async function removeFiles(paths: string[]): Promise<void> {
  try {
    await createSupabaseAdminClient().storage.from(COVER_BUCKET).remove(paths);
  } catch {
    // Best effort. A file we could not remove right now is queued by the caller when it matters.
  }
}

/**
 * Stores a processed cover (WebP files from `processCover`) and points the event at it. The previous cover's files
 * are queued for deletion in the same transaction. Files are uploaded first and removed again if the database
 * refuses, so a refused request leaves nothing behind.
 */
export async function setEventCover(
  actor: Profile,
  eventId: string,
  files: CoverFiles,
  origin: CoverOrigin,
): Promise<SetCoverResult> {
  if (actor.accountStatus !== "active") return { ok: false, error: "forbidden" };

  // Cheap check before touching storage; repeated under the row lock below.
  const [peek] = await db.select({ creatorId: events.creatorId, status: events.status }).from(events).where(eq(events.id, eventId));
  if (!peek) return { ok: false, error: "not_found" };
  const early = permission(actor, peek);
  if (early) return { ok: false, error: early };
  if (!(await checkRateLimit(actor.id, "eventEdit")).ok) return { ok: false, error: "rate_limited" };

  const id = randomUUID();
  const coverPath = `${eventId}/${id}.webp`;
  const thumbPath = `${eventId}/${id}-thumb.webp`;
  const bucket = createSupabaseAdminClient().storage.from(COVER_BUCKET);
  const opts = { contentType: "image/webp", upsert: false, cacheControl: "31536000" };
  const [a, b] = await Promise.all([bucket.upload(coverPath, files.large, opts), bucket.upload(thumbPath, files.thumb, opts)]);
  if (a.error || b.error) {
    await removeFiles([coverPath, thumbPath]);
    return { ok: false, error: "storage_failed" };
  }

  let outcome: SetCoverResult;
  try {
    outcome = await db.transaction(async (tx): Promise<SetCoverResult> => {
      const event = await lockEvent(tx, eventId);
      if (!event) return { ok: false, error: "not_found" };
      if (!(await lockActiveProfile(tx, actor.id))) return { ok: false, error: "forbidden" };
      const denied = permission(actor, event);
      if (denied) return { ok: false, error: denied };
      await tx.update(events)
        .set({ coverPath, coverThumbPath: thumbPath, coverOrigin: origin, updatedAt: new Date() })
        .where(eq(events.id, eventId));
      if (event.coverPath && event.coverThumbPath) {
        await enqueueCleanup(tx, [storageTask(event.coverPath), storageTask(event.coverThumbPath)]);
      }
      await writeAudit(tx, { actorId: actor.id, action: "event.cover_set", entityType: "event", entityId: eventId, metadata: { origin } });
      return { ok: true };
    });
  } catch (e) {
    await removeFiles([coverPath, thumbPath]);
    throw e;
  }
  if (!outcome.ok) await removeFiles([coverPath, thumbPath]);
  else await flushCleanup();
  return outcome;
}

/** Clears an event's cover and queues its files for deletion. Does nothing if there is no cover. */
export async function removeEventCover(actor: Profile, eventId: string): Promise<RemoveCoverResult> {
  if (actor.accountStatus !== "active") return { ok: false, error: "forbidden" };
  if (!(await checkRateLimit(actor.id, "eventEdit")).ok) return { ok: false, error: "rate_limited" };
  const result = await db.transaction(async (tx): Promise<RemoveCoverResult> => {
    const event = await lockEvent(tx, eventId);
    if (!event) return { ok: false, error: "not_found" };
    if (!(await lockActiveProfile(tx, actor.id))) return { ok: false, error: "forbidden" };
    const denied = permission(actor, event, true);
    if (denied) return { ok: false, error: denied };
    if (!event.coverPath || !event.coverThumbPath) return { ok: true };
    await tx.update(events)
      .set({ coverPath: null, coverThumbPath: null, coverOrigin: null, updatedAt: new Date() })
      .where(eq(events.id, eventId));
    await enqueueCleanup(tx, [storageTask(event.coverPath), storageTask(event.coverThumbPath)]);
    await writeAudit(tx, { actorId: actor.id, action: "event.cover_removed", entityType: "event", entityId: eventId });
    return { ok: true };
  });
  if (result.ok) await flushCleanup();
  return result;
}

/**
 * Applies what a share or edit form said about the cover: a new cover, a removal, or nothing. Returns false if the
 * change could not be saved (the event itself is already saved, so callers show a note instead of failing).
 */
export async function applyCoverInput(actor: Profile, eventId: string, input: Extract<CoverInput, { ok: true }>): Promise<boolean> {
  if (input.cover) return (await setEventCover(actor, eventId, input.cover.files, input.cover.origin)).ok;
  if (input.remove) return (await removeEventCover(actor, eventId)).ok;
  return true;
}
