import { checkRateLimit } from "@/lib/rate-limit";
import { lockActiveProfile } from "@/lib/accounts/lock";
import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import type { Profile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { eventAttendance, events, profiles } from "@/lib/db/schema";
import { isPast } from "@/lib/events/present";

export type AttendanceStatus = "going" | "not_going";
export type AttendanceResult =
  | { ok: true; status: AttendanceStatus | null }
  | { ok: false; error: "forbidden" | "not_found" | "not_open" | "rate_limited" };

/**
 * Sets (or clears, with `null`) the member's answer. Allowed only for published events
 * that haven't ended. A shared row lock on the event keeps this consistent with cancel/unpublish
 * (which take an exclusive lock) while still letting many members answer at the same time.
 */
export async function setAttendance(
  actor: Profile,
  eventId: string,
  status: AttendanceStatus | null,
  now: Date = new Date(),
): Promise<AttendanceResult> {
  if (actor.accountStatus !== "active") return { ok: false, error: "forbidden" };
  if (!(await checkRateLimit(actor.id, "attendance")).ok) return { ok: false, error: "rate_limited" };

  return db.transaction(async (tx): Promise<AttendanceResult> => {
    const [event] = await tx.select().from(events).where(eq(events.id, eventId)).for("share");
    if (!event) return { ok: false, error: "not_found" };
    if (event.status !== "published" || isPast(event.startsAt, event.endsAt, now)) return { ok: false, error: "not_open" };
    if (!(await lockActiveProfile(tx, actor.id))) return { ok: false, error: "forbidden" };

    if (status === null) {
      await tx.delete(eventAttendance).where(and(eq(eventAttendance.eventId, eventId), eq(eventAttendance.profileId, actor.id)));
      return { ok: true, status: null };
    }
    await tx.insert(eventAttendance)
      .values({ eventId, profileId: actor.id, status })
      .onConflictDoUpdate({ target: [eventAttendance.eventId, eventAttendance.profileId], set: { status, updatedAt: new Date() } });
    // Not audited: the attendance row is the record, and toggles would grow the audit log without bound.
    return { ok: true, status };
  });
}

// ------------------------------------------------------------------ queries

/** Counts include active members only (suspended and deleted accounts drop out). */
export async function attendanceCounts(eventId: string): Promise<{ going: number; notGoing: number }> {
  const rows = await db
    .select({ status: eventAttendance.status, n: sql<number>`count(*)::int` })
    .from(eventAttendance)
    .innerJoin(profiles, eq(eventAttendance.profileId, profiles.id))
    .where(and(eq(eventAttendance.eventId, eventId), eq(profiles.accountStatus, "active")))
    .groupBy(eventAttendance.status);
  return {
    going: rows.find((r) => r.status === "going")?.n ?? 0,
    notGoing: rows.find((r) => r.status === "not_going")?.n ?? 0,
  };
}

export type Attendee = { username: string; displayName: string; avatarPath: string | null; oauthAvatarUrl: string | null; status: AttendanceStatus };

/** Names are for signed-in members only; callers must not use this for guests. */
export async function listAttendees(eventId: string): Promise<Attendee[]> {
  return db
    .select({
      username: profiles.username, displayName: profiles.displayName, avatarPath: profiles.avatarPath,
      oauthAvatarUrl: profiles.oauthAvatarUrl, status: eventAttendance.status,
    })
    .from(eventAttendance)
    .innerJoin(profiles, eq(eventAttendance.profileId, profiles.id))
    .where(and(eq(eventAttendance.eventId, eventId), eq(profiles.accountStatus, "active")))
    .orderBy(asc(eventAttendance.updatedAt))
    .limit(500);
}

export async function getMyAttendance(eventId: string, profileId: string): Promise<AttendanceStatus | null> {
  const [r] = await db.select({ status: eventAttendance.status }).from(eventAttendance)
    .where(and(eq(eventAttendance.eventId, eventId), eq(eventAttendance.profileId, profileId))).limit(1);
  return r?.status ?? null;
}

/** Cancelled events the member had marked Going (recent ones), for the notice on "My events". */
export async function listCancelledGoing(profileId: string, now: Date = new Date()) {
  const since = new Date(now.getTime() - 30 * 86_400_000);
  return db
    .select({ id: events.id, slug: events.slug, title: events.title, startsAt: events.startsAt, timezone: events.timezone })
    .from(eventAttendance)
    .innerJoin(events, eq(eventAttendance.eventId, events.id))
    .where(and(
      eq(eventAttendance.profileId, profileId), eq(eventAttendance.status, "going"), eq(events.status, "cancelled"),
      gt(events.cancelledAt, since),
    ))
    .orderBy(desc(events.cancelledAt)).limit(20);
}
