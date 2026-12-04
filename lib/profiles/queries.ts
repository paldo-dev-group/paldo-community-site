import { and, asc, desc, eq, gt, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { eventAttendance, events, profileSocialLinks, profiles, recapPosts } from "@/lib/db/schema";
import { avatarPublicUrl } from "@/lib/media/avatar";
import { DEFAULT_DURATION_HOURS } from "@/lib/events/present";
import { DIRECTORY_PAGE_SIZE, escapeLike } from "@/lib/profiles/directory";
import type { SocialPlatform } from "@/lib/profiles/social";
import type { Profession } from "@/lib/validation/profile";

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

// The lists and the counts share these conditions, so a count always matches what its list would show.
const sharedWhere = (profileId: string) =>
  and(eq(events.creatorId, profileId), eq(events.showAttribution, true), sql`${events.status} in ('published','cancelled')`);
const goingWhere = (profileId: string, now: Date) =>
  and(eq(eventAttendance.profileId, profileId), eq(eventAttendance.status, "going"), eq(events.status, "published"),
    gt(endExpr, sql`${now.toISOString()}::timestamptz`));
/** Visible recaps on published events (the same rule as `listMemberRecaps`). */
export const memberRecapsWhere = (profileId: string) =>
  and(eq(recapPosts.authorId, profileId), eq(recapPosts.status, "visible"), eq(events.status, "published"));

/** Public, attributed events this member shared (never events they shared anonymously). */
export async function listSharedEvents(profileId: string, limit = 10) {
  return db.select({ id: events.id, slug: events.slug, title: events.title, startsAt: events.startsAt, timezone: events.timezone, status: events.status })
    .from(events)
    .where(sharedWhere(profileId))
    .orderBy(desc(events.startsAt)).limit(limit);
}

/** Upcoming published events the member marked Going. Only shown to signed-in members. */
export async function listUpcomingGoing(profileId: string, now: Date, limit = 10) {
  return db.select({ id: events.id, slug: events.slug, title: events.title, startsAt: events.startsAt, timezone: events.timezone, status: events.status })
    .from(eventAttendance)
    .innerJoin(events, eq(eventAttendance.eventId, events.id))
    .where(goingWhere(profileId, now))
    .orderBy(asc(events.startsAt)).limit(limit);
}

export type MemberCounts = { shared: number; going: number | null; recaps: number | null };

/**
 * Totals for the profile's counts row. Going and recaps are for signed-in viewers only: for guests they are not
 * queried at all and come back as null.
 */
export async function getMemberCounts(profileId: string, now: Date, opts: { signedIn: boolean } = { signedIn: true }): Promise<MemberCounts> {
  const n = sql<number>`count(*)::int`;
  const shared = db.select({ n }).from(events).where(sharedWhere(profileId)).then(([r]) => r?.n ?? 0);
  if (!opts.signedIn) return { shared: await shared, going: null, recaps: null };
  const [s, [g], [r]] = await Promise.all([
    shared,
    db.select({ n }).from(eventAttendance).innerJoin(events, eq(eventAttendance.eventId, events.id)).where(goingWhere(profileId, now)),
    db.select({ n }).from(recapPosts).innerJoin(events, eq(recapPosts.eventId, events.id)).where(memberRecapsWhere(profileId)),
  ]);
  return { shared: s, going: g?.n ?? 0, recaps: r?.n ?? 0 };
}

// ------------------------------------------------------------- Paldo Gang directory

export type DirectoryMember = {
  id: string; username: string; displayName: string; headline: string | null; profession: Profession | null;
  avatarPath: string | null; oauthAvatarUrl: string | null; platforms: SocialPlatform[];
};

/**
 * The member directory. Only active members who stay listed appear; guests (signedIn: false) see only those who
 * also made their profile public. Search covers name, username, headline and skills, with wildcards escaped.
 */
export async function listDirectory(p: {
  signedIn: boolean; profession?: Profession | null; q?: string; page?: number; pageSize?: number;
}): Promise<{ members: DirectoryMember[]; hasMore: boolean }> {
  const pageSize = Math.min(Math.max(p.pageSize ?? DIRECTORY_PAGE_SIZE, 1), 100);
  const page = Math.min(Math.max(Math.trunc(p.page ?? 1) || 1, 1), 1000);
  const conds: SQL[] = [eq(profiles.accountStatus, "active"), eq(profiles.listedInDirectory, true)];
  if (!p.signedIn) conds.push(eq(profiles.visibility, "public"));
  if (p.profession) conds.push(eq(profiles.profession, p.profession));
  // Control characters are dropped: Postgres rejects NUL bytes, and none belong in a name search.
  const term = (p.q ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80);
  if (term) {
    const pattern = `%${escapeLike(term)}%`;
    conds.push(or(
      ilike(profiles.displayName, pattern), ilike(profiles.username, pattern), ilike(profiles.headline, pattern),
      sql`array_to_string(${profiles.skills}, ' ') ilike ${pattern}`,
    )!);
  }
  const rows = await db
    .select({
      id: profiles.id, username: profiles.username, displayName: profiles.displayName, headline: profiles.headline,
      profession: profiles.profession, avatarPath: profiles.avatarPath, oauthAvatarUrl: profiles.oauthAvatarUrl,
    })
    .from(profiles)
    .where(and(...conds))
    .orderBy(sql`lower(${profiles.displayName})`, asc(profiles.id))
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);
  const hasMore = rows.length > pageSize;
  const shown = rows.slice(0, pageSize);
  const links = shown.length === 0 ? [] : await db
    .select({ profileId: profileSocialLinks.profileId, platform: profileSocialLinks.platform })
    .from(profileSocialLinks)
    .where(inArray(profileSocialLinks.profileId, shown.map((r) => r.id)))
    .orderBy(asc(profileSocialLinks.sortOrder), asc(profileSocialLinks.createdAt));
  return {
    members: shown.map((r) => ({ ...r, platforms: links.filter((l) => l.profileId === r.id).map((l) => l.platform) })),
    hasMore,
  };
}
