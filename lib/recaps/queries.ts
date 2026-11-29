import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Role } from "@/lib/auth/roles";
import { hasRole } from "@/lib/auth/roles";
import { db } from "@/lib/db/client";
import { events, profiles, recapPhotos, recapPosts } from "@/lib/db/schema";

/** Visible posts by active members on published events. Hidden and deleted content is never counted. */
export async function recapCount(eventId: string): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(recapPosts)
    .innerJoin(profiles, eq(recapPosts.authorId, profiles.id))
    .where(and(eq(recapPosts.eventId, eventId), eq(recapPosts.status, "visible"), eq(profiles.accountStatus, "active")));
  return r?.n ?? 0;
}

/** The page address comes from the event row, never from the request. */
export async function getEventSlug(eventId: string): Promise<string | null> {
  const [r] = await db.select({ slug: events.slug }).from(events).where(eq(events.id, eventId)).limit(1);
  return r?.slug ?? null;
}

export type RecapPhotoView = { id: string; width: number; height: number; altText: string | null };
export type RecapPostView = {
  id: string; bodyMd: string | null; createdAt: Date; updatedAt: Date; authorId: string;
  author: { username: string; displayName: string; avatarPath: string | null; oauthAvatarUrl: string | null };
  photos: RecapPhotoView[];
};

/** Signed-in members only (callers must not use this for guests). Newest first. */
export async function listEventRecaps(eventId: string, limit = 20): Promise<RecapPostView[]> {
  const posts = await db
    .select({
      id: recapPosts.id, bodyMd: recapPosts.bodyMd, createdAt: recapPosts.createdAt, updatedAt: recapPosts.updatedAt, authorId: recapPosts.authorId,
      username: profiles.username, displayName: profiles.displayName, avatarPath: profiles.avatarPath, oauthAvatarUrl: profiles.oauthAvatarUrl,
    })
    .from(recapPosts).innerJoin(profiles, eq(recapPosts.authorId, profiles.id))
    .where(and(eq(recapPosts.eventId, eventId), eq(recapPosts.status, "visible"), eq(profiles.accountStatus, "active")))
    .orderBy(desc(recapPosts.createdAt)).limit(limit);
  if (posts.length === 0) return [];
  const photos = await db.select({ id: recapPhotos.id, postId: recapPhotos.postId, width: recapPhotos.width, height: recapPhotos.height, altText: recapPhotos.altText })
    .from(recapPhotos)
    .where(and(inArray(recapPhotos.postId, posts.map((p) => p.id)), eq(recapPhotos.status, "visible")))
    .orderBy(asc(recapPhotos.createdAt));
  return posts
    .map((p) => ({
      id: p.id, bodyMd: p.bodyMd, createdAt: p.createdAt, updatedAt: p.updatedAt, authorId: p.authorId,
      author: { username: p.username, displayName: p.displayName, avatarPath: p.avatarPath, oauthAvatarUrl: p.oauthAvatarUrl },
      photos: photos.filter((x) => x.postId === p.id).map(({ id, width, height, altText }) => ({ id, width, height, altText })),
    }))
    // A post whose text and photos are all gone has nothing to show.
    .filter((p) => p.bodyMd || p.photos.length > 0);
}

/** A member's recent recaps for their profile page (published events only). */
export async function listMemberRecaps(profileId: string, limit = 10) {
  return db
    .select({ id: recapPosts.id, bodyMd: recapPosts.bodyMd, createdAt: recapPosts.createdAt, slug: events.slug, title: events.title })
    .from(recapPosts).innerJoin(events, eq(recapPosts.eventId, events.id))
    .where(and(eq(recapPosts.authorId, profileId), eq(recapPosts.status, "visible"), eq(events.status, "published")))
    .orderBy(desc(recapPosts.createdAt)).limit(limit);
}

export type ServablePhoto = { storagePath: string; thumbPath: string };

/**
 * Looks up a photo for serving. Members see only visible photos of visible posts by active authors
 * on published events. Moderators can also see hidden ones (to review reports).
 */
export async function getServablePhoto(photoId: string, viewer: { role: Role }): Promise<ServablePhoto | null> {
  const [row] = await db
    .select({
      storagePath: recapPhotos.storagePath, thumbPath: recapPhotos.thumbPath, photoStatus: recapPhotos.status,
      postStatus: recapPosts.status, eventStatus: events.status, authorStatus: profiles.accountStatus,
    })
    .from(recapPhotos)
    .innerJoin(recapPosts, eq(recapPhotos.postId, recapPosts.id))
    .innerJoin(events, eq(recapPosts.eventId, events.id))
    .innerJoin(profiles, eq(recapPosts.authorId, profiles.id))
    .where(eq(recapPhotos.id, photoId)).limit(1);
  if (!row || row.photoStatus === "deleted" || row.postStatus === "deleted") return null;
  const ok = row.photoStatus === "visible" && row.postStatus === "visible" && row.eventStatus === "published" && row.authorStatus === "active";
  if (!ok && !hasRole(viewer, "moderator")) return null;
  return { storagePath: row.storagePath, thumbPath: row.thumbPath };
}
