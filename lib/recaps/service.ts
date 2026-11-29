import { checkRateLimit } from "@/lib/rate-limit";
import { randomBytes } from "node:crypto";
import { and, count, eq, ne } from "drizzle-orm";
import { writeAudit } from "@/lib/audit/log";
import type { Profile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { events, profiles, recapPhotos, recapPosts } from "@/lib/db/schema";
import {
  MAX_PHOTOS_PER_MEMBER_PER_EVENT, MAX_PHOTOS_PER_POST, RECAP_BUCKET, processRecapPhoto, type RecapPhotoError,
} from "@/lib/media/recap";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { cleanText } from "@/lib/validation/event";

export const MAX_RECAP_BODY = 2000;
export const MAX_POSTS_PER_MEMBER_PER_EVENT = 5;
export const MAX_ALT_TEXT = 200;

export type RecapError = "forbidden" | "not_found" | "not_open" | "invalid" | "limit" | "rate_limited";
export type RecapResult<T = object> = ({ ok: true } & T) | { ok: false; error: RecapError };

const active = (a: Profile) => a.accountStatus === "active";

/** Recaps open once the event has started, and only for published (not cancelled/unpublished) events. */
export function recapsOpen(event: { status: string; startsAt: Date }, now: Date): boolean {
  return event.status === "published" && event.startsAt.getTime() <= now.getTime();
}

/** Files are removed after the database change commits; a failure leaves harmless, unreachable orphans. */
export async function removeRecapFiles(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await createSupabaseAdminClient().storage.from(RECAP_BUCKET).remove(paths);
  if (error) console.error("recap file cleanup failed", error.message);
}

function parseBody(raw: string | null | undefined): { ok: true; value: string | null } | { ok: false } {
  const text = cleanText(raw ?? "", true);
  if (text.length > MAX_RECAP_BODY) return { ok: false };
  return { ok: true, value: text.length > 0 ? text : null };
}

// ---------------------------------------------------------------- posts

export async function createRecapPost(
  actor: Profile, eventId: string, rawBody: string | null, now: Date = new Date(),
): Promise<RecapResult<{ postId: string }>> {
  if (!active(actor)) return { ok: false, error: "forbidden" };
  if (!(await checkRateLimit(actor.id, "recapPost")).ok) return { ok: false, error: "rate_limited" };
  const body = parseBody(rawBody);
  if (!body.ok) return { ok: false, error: "invalid" };

  return db.transaction(async (tx): Promise<RecapResult<{ postId: string }>> => {
    // Lock order: event (shared) then the member's profile row, same everywhere.
    const [event] = await tx.select().from(events).where(eq(events.id, eventId)).for("share");
    if (!event) return { ok: false, error: "not_found" };
    if (!recapsOpen(event, now)) return { ok: false, error: "not_open" };

    // Re-check the account under the lock: it may have been suspended since the request began.
    const [me] = await tx.select({ s: profiles.accountStatus }).from(profiles).where(eq(profiles.id, actor.id)).for("update");
    if (me?.s !== "active") return { ok: false, error: "forbidden" };
    const [{ n }] = await tx.select({ n: count() }).from(recapPosts)
      .where(and(eq(recapPosts.eventId, eventId), eq(recapPosts.authorId, actor.id), ne(recapPosts.status, "deleted")));
    if (n >= MAX_POSTS_PER_MEMBER_PER_EVENT) return { ok: false, error: "limit" };

    const [post] = await tx.insert(recapPosts).values({ eventId, authorId: actor.id, bodyMd: body.value }).returning({ id: recapPosts.id });
    await writeAudit(tx, { actorId: actor.id, action: "recap.post_created", entityType: "recap_post", entityId: post.id });
    return { ok: true, postId: post.id };
  });
}

export async function editRecapPost(actor: Profile, postId: string, rawBody: string | null): Promise<RecapResult> {
  if (!active(actor)) return { ok: false, error: "forbidden" };
  if (!(await checkRateLimit(actor.id, "recapPost")).ok) return { ok: false, error: "rate_limited" };
  const body = parseBody(rawBody);
  if (!body.ok) return { ok: false, error: "invalid" };

  return db.transaction(async (tx): Promise<RecapResult> => {
    const [post] = await tx.select().from(recapPosts).where(eq(recapPosts.id, postId)).for("update");
    if (!post || post.status !== "visible") return { ok: false, error: "not_found" };
    if (post.authorId !== actor.id) return { ok: false, error: "forbidden" };
    await tx.update(recapPosts).set({ bodyMd: body.value, updatedAt: new Date() }).where(eq(recapPosts.id, postId));
    return { ok: true };
  });
}

/** Authors delete their own posts (and the photos with them). Moderators hide through reports. */
export async function deleteRecapPost(actor: Profile, postId: string): Promise<RecapResult> {
  if (!active(actor)) return { ok: false, error: "forbidden" };
  const paths = await db.transaction(async (tx): Promise<string[] | RecapError> => {
    const [post] = await tx.select().from(recapPosts).where(eq(recapPosts.id, postId)).for("update");
    if (!post || post.status === "deleted") return "not_found";
    if (post.authorId !== actor.id) return "forbidden";
    const photos = await tx.select().from(recapPhotos).where(and(eq(recapPhotos.postId, postId), ne(recapPhotos.status, "deleted")));
    await tx.update(recapPhotos).set({ status: "deleted" }).where(eq(recapPhotos.postId, postId));
    await tx.update(recapPosts).set({ status: "deleted", updatedAt: new Date() }).where(eq(recapPosts.id, postId));
    await writeAudit(tx, { actorId: actor.id, action: "recap.post_deleted", entityType: "recap_post", entityId: postId });
    return photos.flatMap((p) => [p.storagePath, p.thumbPath]);
  });
  if (typeof paths === "string") return { ok: false, error: paths };
  await removeRecapFiles(paths);
  return { ok: true };
}

// ---------------------------------------------------------------- photos

export type PhotoError = RecapError | RecapPhotoError | "storage_failed" | "rate_limited";

type Reader = Pick<typeof db, "select">;

/** Photos still counting toward the caps (hidden ones count; deleted ones don't). */
async function photoCounts(ex: Reader, postId: string, eventId: string, authorId: string): Promise<{ inPost: number; mine: number }> {
  const [{ inPost }] = await ex.select({ inPost: count() }).from(recapPhotos)
    .where(and(eq(recapPhotos.postId, postId), ne(recapPhotos.status, "deleted")));
  const [{ mine }] = await ex.select({ mine: count() }).from(recapPhotos)
    .innerJoin(recapPosts, eq(recapPhotos.postId, recapPosts.id))
    .where(and(eq(recapPosts.eventId, eventId), eq(recapPosts.authorId, authorId), ne(recapPhotos.status, "deleted")));
  return { inPost, mine };
}

/**
 * Processes one photo in memory (the original bytes are never stored), stores the two WebP
 * files in the private bucket, then records them under the same locks the limits depend on.
 */
export async function addRecapPhoto(
  actor: Profile, postId: string, file: Buffer, altRaw: string | null, now: Date = new Date(),
): Promise<{ ok: true; photoId: string } | { ok: false; error: PhotoError }> {
  if (!active(actor)) return { ok: false, error: "forbidden" };
  if (!(await checkRateLimit(actor.id, "photoUpload")).ok) return { ok: false, error: "rate_limited" };
  const alt = cleanText(altRaw ?? "").slice(0, MAX_ALT_TEXT);

  // Cheap checks first so a refused request doesn't spend CPU on image processing.
  // This also checks the event and both photo caps, so a member who is over a limit can't make us decode images.
  // The same checks run again under locks before saving, which is what makes them race-proof.
  const [pre] = await db
    .select({ eventId: recapPosts.eventId, authorId: recapPosts.authorId, status: recapPosts.status, eventStatus: events.status, startsAt: events.startsAt })
    .from(recapPosts).innerJoin(events, eq(recapPosts.eventId, events.id)).where(eq(recapPosts.id, postId));
  if (!pre || pre.status !== "visible") return { ok: false, error: "not_found" };
  if (pre.authorId !== actor.id) return { ok: false, error: "forbidden" };
  if (!recapsOpen({ status: pre.eventStatus, startsAt: pre.startsAt }, now)) return { ok: false, error: "not_open" };
  const early = await photoCounts(db, postId, pre.eventId, actor.id);
  if (early.inPost >= MAX_PHOTOS_PER_POST || early.mine >= MAX_PHOTOS_PER_MEMBER_PER_EVENT) return { ok: false, error: "limit" };

  const processed = await processRecapPhoto(file);
  if (!processed.ok) return { ok: false, error: processed.error };

  const base = `${pre.eventId}/${randomBytes(16).toString("hex")}`; // unguessable; no user-controlled segment
  const storagePath = `${base}-2048.webp`;
  const thumbPath = `${base}-480.webp`;
  const bucket = createSupabaseAdminClient().storage.from(RECAP_BUCKET);
  const opts = { contentType: "image/webp", cacheControl: "300", upsert: false };
  const [a, b] = await Promise.all([bucket.upload(storagePath, processed.large, opts), bucket.upload(thumbPath, processed.thumb, opts)]);
  if (a.error || b.error) {
    await removeRecapFiles([storagePath, thumbPath]);
    return { ok: false, error: "storage_failed" };
  }

  try {
    const result = await db.transaction(async (tx): Promise<{ ok: true; photoId: string } | { ok: false; error: RecapError }> => {
      const [event] = await tx.select().from(events).where(eq(events.id, pre.eventId)).for("share");
      if (!event) return { ok: false, error: "not_found" };
      if (!recapsOpen(event, now)) return { ok: false, error: "not_open" };
      // Re-check the account under the lock: it may have been suspended while the photo was processing.
      const [me] = await tx.select({ s: profiles.accountStatus }).from(profiles).where(eq(profiles.id, actor.id)).for("update");
      if (me?.s !== "active") return { ok: false, error: "forbidden" };
      const [post] = await tx.select().from(recapPosts).where(eq(recapPosts.id, postId)).for("update");
      if (!post || post.status !== "visible" || post.authorId !== actor.id) return { ok: false, error: "not_found" };

      const { inPost, mine } = await photoCounts(tx, postId, pre.eventId, actor.id);
      if (inPost >= MAX_PHOTOS_PER_POST || mine >= MAX_PHOTOS_PER_MEMBER_PER_EVENT) return { ok: false, error: "limit" };

      const [photo] = await tx.insert(recapPhotos).values({
        postId, storagePath, thumbPath, width: processed.width, height: processed.height, altText: alt || null,
      }).returning({ id: recapPhotos.id });
      return { ok: true, photoId: photo.id };
    });
    if (!result.ok) await removeRecapFiles([storagePath, thumbPath]);
    return result;
  } catch (e) {
    await removeRecapFiles([storagePath, thumbPath]);
    throw e;
  }
}

export async function removeRecapPhoto(actor: Profile, photoId: string): Promise<RecapResult> {
  if (!active(actor)) return { ok: false, error: "forbidden" };
  const paths = await db.transaction(async (tx): Promise<string[] | RecapError> => {
    const [row] = await tx.select({ photo: recapPhotos, authorId: recapPosts.authorId })
      .from(recapPhotos).innerJoin(recapPosts, eq(recapPhotos.postId, recapPosts.id))
      .where(eq(recapPhotos.id, photoId)).for("update", { of: recapPhotos });
    if (!row || row.photo.status === "deleted") return "not_found";
    if (row.authorId !== actor.id) return "forbidden";
    await tx.update(recapPhotos).set({ status: "deleted" }).where(eq(recapPhotos.id, photoId));
    await writeAudit(tx, { actorId: actor.id, action: "recap.photo_deleted", entityType: "recap_photo", entityId: photoId });
    return [row.photo.storagePath, row.photo.thumbPath];
  });
  if (typeof paths === "string") return { ok: false, error: paths };
  await removeRecapFiles(paths);
  return { ok: true };
}
