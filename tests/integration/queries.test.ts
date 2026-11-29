import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { events } from "@/lib/db/schema";
import { recordOutboundClick } from "@/lib/events/clicks";
import { getEventBySlug, listPublicEvents } from "@/lib/events/queries";
import { shareEvent } from "@/lib/events/service";
import { cancelEvent } from "@/lib/moderation/service";
import { Fixture, approveTest } from "./helpers";

const fx = new Fixture();
let mod: Awaited<ReturnType<Fixture["user"]>>;
let author: Awaited<ReturnType<Fixture["user"]>>;

async function published(title: string, overrides = {}) {
  const r = await shareEvent(await fx.user("member"), fx.event({ title, ...overrides })); // fresh author: avoids the daily limit
  if (!r.ok) throw new Error(r.error);
  fx.track(r.eventId);
  const a = await approveTest(mod, r.eventId, { announcement: "none" });
  if (!a.ok) throw new Error(a.error);
  return r;
}

beforeAll(async () => {
  await fx.destination();
  mod = await fx.user("moderator");
  author = await fx.user("member");
});
afterAll(async () => { await fx.cleanup(); });

describe("public queries", () => {
  it("lists published upcoming events, searchable, and hides pending ones", async () => {
    const live = await published("Zebra Upcoming Meetup");
    const pending = await shareEvent(await fx.user("member"), fx.event({ title: "Zebra Pending Hidden" }));
    if (pending.ok) fx.track(pending.eventId);

    const list = await listPublicEvents({ when: "upcoming", q: "zebra" });
    expect(list.map((e) => e.slug)).toContain(live.slug);
    expect(list.some((e) => e.title === "Zebra Pending Hidden")).toBe(false);
    expect(await listPublicEvents({ when: "upcoming", q: "100%_nomatch" })).toEqual([]); // LIKE wildcards are escaped
    expect((await listPublicEvents({ format: "online", q: "zebra" }))).toEqual([]);
  });

  it("moves an event to 'past' once it has ended and never lists cancelled events as upcoming", async () => {
    const r = await published("Zebra Ended Event");
    await db.update(events).set({ startsAt: new Date(Date.now() - 6 * 3_600_000) }).where(eq(events.id, r.eventId));
    expect((await listPublicEvents({ when: "past", q: "zebra ended" })).map((e) => e.slug)).toContain(r.slug);
    expect((await listPublicEvents({ when: "upcoming", q: "zebra ended" }))).toEqual([]);

    const c = await published("Zebra Cancelled Event");
    await cancelEvent(mod, c.eventId, "weather");
    expect((await listPublicEvents({ when: "upcoming", q: "zebra cancelled" }))).toEqual([]);
  });

  it("hides attribution when the sharer opted out", async () => {
    const r = await published("Zebra Anonymous Share", { showAttribution: false });
    const [row] = await listPublicEvents({ when: "upcoming", q: "zebra anonymous" });
    expect(row.slug).toBe(r.slug);
    expect(row.sharedBy).toBeNull();
  });

  it("only shows non-public events to the sharer and moderators", async () => {
    const r = await shareEvent(author, fx.event({ title: "Zebra Private Pending" }));
    if (!r.ok) throw new Error(r.error);
    fx.track(r.eventId);
    const stranger = await fx.user("member");
    expect(await getEventBySlug(r.slug, null)).toBeNull();
    expect(await getEventBySlug(r.slug, { id: stranger.id, role: "member" })).toBeNull();
    expect((await getEventBySlug(r.slug, { id: author.id, role: "member" }))?.viewerCanSeeNonPublic).toBe(true);
    expect((await getEventBySlug(r.slug, { id: mod.id, role: "moderator" }))?.title).toBe("Zebra Private Pending");
  });

  it("counts outbound clicks per day without storing who clicked", async () => {
    const r = await published("Zebra Clicked Event");
    await recordOutboundClick(r.eventId);
    await Promise.all([recordOutboundClick(r.eventId), recordOutboundClick(r.eventId)]);
    const rows = await db.execute<{ count: number }>(
      (await import("drizzle-orm")).sql`select count from event_link_clicks where event_id = ${r.eventId}`,
    );
    expect(rows.map((x) => x.count)).toEqual([3]);
  });
});
