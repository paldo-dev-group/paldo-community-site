import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { eventAttendance, events, recapPosts } from "@/lib/db/schema";
import { shareEvent } from "@/lib/events/service";
import { getMemberCounts, listSharedEvents, listUpcomingGoing } from "@/lib/profiles/queries";
import { listMemberRecaps } from "@/lib/recaps/queries";
import { Fixture, approveTest } from "./helpers";

const fx = new Fixture();
let mod: Awaited<ReturnType<Fixture["user"]>>;
beforeAll(async () => { await fx.destination(); mod = await fx.user("moderator"); });
afterAll(async () => { await fx.cleanup(); });

/** A published event created by `creatorId` (shared by a fresh member to stay under share limits, then reassigned). */
async function eventOf(creatorId: string, set: Partial<typeof events.$inferInsert> = {}) {
  const r = await shareEvent(await fx.user("member"), fx.event());
  if (!r.ok) throw new Error(r.error);
  fx.track(r.eventId);
  const a = await approveTest(mod, r.eventId, { announcement: "none" });
  if (!a.ok) throw new Error(a.error);
  await db.update(events).set({ creatorId, ...set }).where(eq(events.id, r.eventId));
  return r.eventId;
}

describe("member counts", () => {
  it("count exactly what the profile lists show: attributed public shares, upcoming going, visible recaps", async () => {
    const m = await fx.user("member");
    const other = await fx.user("member");
    const now = new Date();

    // Shared: published + cancelled attributed count; anonymous and pending do not.
    const live = await eventOf(m.id);
    const cancelled = await eventOf(m.id, { status: "cancelled" });
    await eventOf(m.id, { showAttribution: false });
    await eventOf(m.id, { status: "pending_review", publishedAt: null });

    // Going: an upcoming published event counts; past and cancelled ones do not.
    const upcoming = await eventOf(other.id);
    const past = await eventOf(other.id, { startsAt: new Date(now.getTime() - 3 * 86_400_000), endsAt: new Date(now.getTime() - 3 * 86_400_000 + 3_600_000) });
    await db.insert(eventAttendance).values([
      { eventId: upcoming, profileId: m.id, status: "going" },
      { eventId: past, profileId: m.id, status: "going" },
      { eventId: cancelled, profileId: m.id, status: "going" },
      { eventId: live, profileId: m.id, status: "not_going" },
    ]);

    // Recaps: visible on a published event counts; hidden, and on a cancelled event, do not.
    await db.insert(recapPosts).values([
      { eventId: upcoming, authorId: m.id, bodyMd: "great", status: "visible" },
      { eventId: live, authorId: m.id, bodyMd: "hidden one", status: "hidden" },
      { eventId: cancelled, authorId: m.id, bodyMd: "on cancelled", status: "visible" },
    ]);

    const c = await getMemberCounts(m.id, now);
    expect(c).toEqual({ shared: 2, going: 1, recaps: 1 });

    // Same rules as the lists (which are capped at 10 rows).
    expect((await listSharedEvents(m.id)).length).toBe(c.shared);
    expect((await listUpcomingGoing(m.id, now)).length).toBe(c.going);
    expect((await listMemberRecaps(m.id)).length).toBe(c.recaps);
  });

  it("for guests counts only public shares and never queries going or recaps", async () => {
    const m = await fx.user("member");
    await eventOf(m.id);
    expect(await getMemberCounts(m.id, new Date(), { signedIn: false })).toEqual({ shared: 1, going: null, recaps: null });
  });

  it("is zero for a member with no activity", async () => {
    const m = await fx.user("member");
    expect(await getMemberCounts(m.id, new Date())).toEqual({ shared: 0, going: 0, recaps: 0 });
  });
});
