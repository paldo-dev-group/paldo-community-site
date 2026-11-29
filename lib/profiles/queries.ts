import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { eventAttendance, events, profileSocialLinks, profiles } from "@/lib/db/schema";
import { avatarPublicUrl } from "@/lib/media/avatar";
import { DEFAULT_DURATION_HOURS } from "@/lib/events/present";

export type PublicProfile = typeof profiles.$inferSelect;

/** Active accounts only: suspended and deleted profiles are never shown. */
export async function getActiveProfileByUsername(username: string): Promise<PublicProfile | null> {
  const [p] = await db.select().from(profiles).where(and(eq(profiles.username, username.toLowerCase()), eq(profiles.accountStatus, "active"))).limit(1);
  return p ?? null;
}

export function avatarSrc(p: Pick<PublicProfile, "avatarPath" | "oauthAvatarUrl">, size: "large" | "small"): string | null {
  if (p.avatarPath) return avatarPublicUrl(p.avatarPath, size);
  return p.oauthAvatarUrl?.startsWith("https://") ? p.oauthAvatarUrl : null;
}

export async function getProfileSocialLinks(profileId: string) {
  return db.select().from(profileSocialLinks).where(eq(profileSocialLinks.profileId, profileId)).orderBy(asc(profileSocialLinks.sortOrder), asc(profileSocialLinks.createdAt));
}

const endExpr = sql`coalesce(${events.endsAt}, ${events.startsAt} + make_interval(hours => ${sql.raw(String(DEFAULT_DURATION_HOURS))}))`;

/** Public, attributed events this member shared (never events they shared anonymously). */
export async function listSharedEvents(profileId: string, limit = 10) {
  return db.select({ id: events.id, slug: events.slug, title: events.title, startsAt: events.startsAt, timezone: events.timezone, status: events.status })
    .from(events)
    .where(and(eq(events.creatorId, profileId), eq(events.showAttribution, true), sql`${events.status} in ('published','cancelled')`))
    .orderBy(desc(events.startsAt)).limit(limit);
}

/** Upcoming published events the member marked Going. Only shown to signed-in members. */
export async function listUpcomingGoing(profileId: string, now: Date, limit = 10) {
  const nowSql = sql`${now.toISOString()}::timestamptz`;
  return db.select({ id: events.id, slug: events.slug, title: events.title, startsAt: events.startsAt, timezone: events.timezone, status: events.status })
    .from(eventAttendance)
    .innerJoin(events, eq(eventAttendance.eventId, events.id))
    .where(and(eq(eventAttendance.profileId, profileId), eq(eventAttendance.status, "going"), eq(events.status, "published"), gt(endExpr, nowSql)))
    .orderBy(asc(events.startsAt)).limit(limit);
}
