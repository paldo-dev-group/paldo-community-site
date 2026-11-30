import { eq, like, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runCleanupTasks } from "@/lib/accounts/cleanup";
import { suspendAccount } from "@/lib/accounts/service";
import { db } from "@/lib/db/client";
import { auditLogs, cleanupTasks, events } from "@/lib/db/schema";
import { removeEventCover, setEventCover } from "@/lib/events/cover";
import { shareEvent, withdrawEvent } from "@/lib/events/service";
import { COVER_BUCKET, processCover } from "@/lib/media/cover";
import { publishEventDirectly, rejectEvent, unpublishEvent } from "@/lib/moderation/service";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { Fixture, approveTest } from "./helpers";

const fx = new Fixture();
let eventId: string;

beforeAll(async () => {
  const owner = await fx.user("member");
  const [row] = await db.insert(events).values({
    shortId: Math.random().toString(36).slice(2, 10), slug: `it-cover-${Math.random().toString(36).slice(2, 8)}`,
    creatorId: owner.id, url: "https://example.com/it-cover", canonicalUrl: "https://example.com/it-cover",
    title: "IT cover schema", startsAt: new Date(Date.now() + 86_400_000),
  }).returning({ id: events.id });
  eventId = fx.track(row.id);
});
afterAll(async () => { await fx.cleanup(); });

const run = (statement: ReturnType<typeof sql>) => db.execute(statement);
const code = (e: unknown) => String((e as { cause?: { code?: string }; code?: string })?.cause?.code ?? (e as { code?: string })?.code);

async function failure(statement: ReturnType<typeof sql>) {
  try {
    await run(statement);
  } catch (e) {
    return e;
  }
  return undefined;
}

describe("events cover columns", () => {
  it("a new event has no cover (all three columns empty)", async () => {
    const [row] = await run(sql`select cover_path, cover_thumb_path, cover_origin from events where id = ${eventId}`);
    expect(row).toEqual({ cover_path: null, cover_thumb_path: null, cover_origin: null });
  });

  it("accepts a complete cover, from a link or an upload, and clearing it again", async () => {
    for (const origin of ["link", "upload"]) {
      await run(sql`update events set cover_path = ${`${eventId}/a.webp`}, cover_thumb_path = ${`${eventId}/a-thumb.webp`}, cover_origin = ${origin} where id = ${eventId}`);
      const [row] = await run(sql`select cover_origin from events where id = ${eventId}`);
      expect(row.cover_origin).toBe(origin);
    }
    await run(sql`update events set cover_path = null, cover_thumb_path = null, cover_origin = null where id = ${eventId}`);
  });

  it.each([
    ["only the cover path", sql`update events set cover_path = 'x/a.webp'`],
    ["only the thumbnail path", sql`update events set cover_thumb_path = 'x/a-thumb.webp'`],
    ["only the origin", sql`update events set cover_origin = 'link'`],
    ["a path and thumbnail but no origin", sql`update events set cover_path = 'x/a.webp', cover_thumb_path = 'x/t.webp'`],
  ])("refuses a partial cover: %s", async (_name, set) => {
    const e = await failure(sql`${set} where id = ${eventId}`);
    expect(e).toBeDefined();
    expect(code(e)).toBe("23514"); // check_violation
  });

  it("refuses an unknown origin", async () => {
    const e = await failure(sql`update events set cover_path = 'x/a.webp', cover_thumb_path = 'x/t.webp', cover_origin = 'scraped' where id = ${eventId}`);
    expect(code(e)).toBe("23514");
  });

  it("leaves the event unchanged after a refused update", async () => {
    const [row] = await db.select({ title: events.title }).from(events).where(eq(events.id, eventId));
    expect(row.title).toBe("IT cover schema");
    const [cover] = await run(sql`select cover_path from events where id = ${eventId}`);
    expect(cover.cover_path).toBeNull();
  });
});


// ------------------------------------------------------------------ service rules

const storage = () => createSupabaseAdminClient().storage.from(COVER_BUCKET);
const filesOf = async (id: string) => ((await storage().list(id)).data ?? []).map((f) => f.name);
const coverOf = async (id: string) => (await db.select().from(events).where(eq(events.id, id)))[0];
const queued = async (id: string) =>
  (await db.select().from(cleanupTasks).where(like(cleanupTasks.path, `${id}/%`))).map((t) => t.path!).sort();
async function files(color = 120) {
  const png = await sharp({ create: { width: 1300, height: 700, channels: 3, background: { r: 30, g: color, b: 200 } } }).png().toBuffer();
  const r = await processCover(png);
  if (!r.ok) throw new Error("fixture cover failed");
  return { large: r.large, thumb: r.thumb };
}

describe("cover rules", () => {
  type Member = Awaited<ReturnType<Fixture["user"]>>;
  let other: Member;
  let mod: Member;
  let admin: Member;

  beforeAll(async () => {
    await fx.destination();
    [other, mod, admin] = [await fx.user("member"), await fx.user("moderator"), await fx.user("admin")];
  });

  /** A pending event with its own fresh owner (each member may only have 3 pending events). */
  async function pendingEvent(who?: Member) {
    const owner = who ?? (await fx.user("member"));
    const r = await shareEvent(owner, fx.event());
    if (!r.ok) throw new Error(`share failed: ${r.error}`);
    return { id: fx.track(r.eventId), owner };
  }

  it("the owner sets a cover on a pending event: files stored, columns set, audited", async () => {
    const { id, owner } = await pendingEvent();
    const r = await setEventCover(owner, id, await files(), "link");
    expect(r.ok).toBe(true);
    const e = await coverOf(id);
    expect(e.coverOrigin).toBe("link");
    expect(e.coverPath).toMatch(new RegExp(`^${id}/[0-9a-f-]+\\.webp$`));
    expect(e.coverThumbPath).toMatch(new RegExp(`^${id}/[0-9a-f-]+-thumb\\.webp$`));
    expect((await filesOf(id)).length).toBe(2);
    const audits = await db.select().from(auditLogs).where(eq(auditLogs.entityId, id));
    expect(audits.some((a) => a.action === "event.cover_set" && a.actorId === owner.id)).toBe(true);
  });

  it("replacing a cover keeps only the new one in use and deletes the old files", async () => {
    const { id, owner } = await pendingEvent();
    await setEventCover(owner, id, await files(60), "upload");
    const before = await coverOf(id);
    await setEventCover(owner, id, await files(180), "upload");
    const after = await coverOf(id);
    expect(after.coverPath).not.toBe(before.coverPath);
    expect(await queued(id)).toEqual([]);
    expect((await filesOf(id)).sort()).toEqual([after.coverPath, after.coverThumbPath].map((p) => p!.split("/")[1]).sort());
  });

  it("a member cannot set a cover on someone else's event or on a published event, and nothing is left in storage", async () => {
    const { id, owner } = await pendingEvent();
    expect(await setEventCover(other, id, await files(), "upload")).toEqual({ ok: false, error: "forbidden" });
    expect(await filesOf(id)).toEqual([]);

    expect((await approveTest(mod, id, { announcement: "none" })).ok).toBe(true);
    expect(await setEventCover(owner, id, await files(), "upload")).toEqual({ ok: false, error: "not_editable" });
    expect(await filesOf(id)).toEqual([]);
    expect((await coverOf(id)).coverPath).toBeNull();
  });

  it("a moderator can set and remove a cover on a published event; removal clears the columns and deletes both files", async () => {
    const { id, owner } = await pendingEvent();
    await approveTest(mod, id, { announcement: "none" });
    expect((await setEventCover(mod, id, await files(), "upload")).ok).toBe(true);
    const e = await coverOf(id);
    expect(await removeEventCover(owner, id)).toEqual({ ok: false, error: "not_editable" }); // the owner can't once it is published
    expect(await removeEventCover(mod, id)).toEqual({ ok: true });
    const after = await coverOf(id);
    expect([after.coverPath, after.coverThumbPath, after.coverOrigin]).toEqual([null, null, null]);
    expect(await queued(id)).toEqual([]);
    expect(await filesOf(id)).toEqual([]);
    expect(e.coverPath).not.toBeNull();
    const audits = await db.select().from(auditLogs).where(eq(auditLogs.entityId, id));
    expect(audits.some((a) => a.action === "event.cover_removed" && a.actorId === mod.id)).toBe(true);
  });

  it("a member with the publish-directly flag can set and remove a cover on their own published event, but not on someone else's", async () => {
    const trusted = await fx.user("member", { canPublishDirectly: true });
    const r = await publishEventDirectly(trusted, fx.event());
    if (!r.ok) throw new Error("publish failed");
    fx.track(r.eventId);
    expect((await setEventCover(trusted, r.eventId, await files(), "upload")).ok).toBe(true);
    expect((await coverOf(r.eventId)).coverOrigin).toBe("upload");
    expect(await setEventCover(other, r.eventId, await files(), "upload")).toEqual({ ok: false, error: "forbidden" });
    expect(await removeEventCover(trusted, r.eventId)).toEqual({ ok: true });
    expect((await coverOf(r.eventId)).coverPath).toBeNull();
  });

  it("removing or replacing a cover deletes the old files right away, without waiting for a manual cleanup", async () => {
    const { id, owner } = await pendingEvent();
    await setEventCover(owner, id, await files(60), "upload");
    const first = await coverOf(id);
    await setEventCover(owner, id, await files(180), "upload");
    expect((await filesOf(id)).sort()).not.toContain(first.coverPath!.split("/")[1]);
    expect((await filesOf(id)).length).toBe(2);
    await removeEventCover(owner, id);
    expect(await filesOf(id)).toEqual([]);
    expect(await queued(id)).toEqual([]);
  });

  it("a moderator can remove a cover from a cancelled or unpublished event (still reachable files must be removable)", async () => {
    const { id } = await pendingEvent();
    await approveTest(mod, id, { announcement: "none" });
    await setEventCover(mod, id, await files(), "upload");
    expect((await unpublishEvent(mod, id, "needs a look")).ok).toBe(true);
    expect(await removeEventCover(mod, id)).toEqual({ ok: true });
    expect((await coverOf(id)).coverPath).toBeNull();
    expect(await removeEventCover(other, id)).toEqual({ ok: false, error: "forbidden" });
  });

  it("removing when there is no cover is a harmless no-op", async () => {
    const { id, owner } = await pendingEvent();
    expect(await removeEventCover(owner, id)).toEqual({ ok: true });
    expect(await queued(id)).toEqual([]);
  });

  it("a suspended member cannot change covers", async () => {
    const m = await fx.user("member");
    const { id } = await pendingEvent(m);
    expect((await suspendAccount(admin, m.id, "test")).ok).toBe(true);
    const suspended = { ...m, accountStatus: "suspended" as const };
    expect(await setEventCover(suspended, id, await files(), "upload")).toEqual({ ok: false, error: "forbidden" });
    expect(await filesOf(id)).toEqual([]);
  });

  it("an unknown event is not_found", async () => {
    expect(await setEventCover(other, "00000000-0000-4000-8000-000000000000", await files(), "upload")).toEqual({ ok: false, error: "not_found" });
  });

  it("withdrawing or rejecting an event removes its cover and queues the files", async () => {
    const { id: a, owner } = await pendingEvent();
    await setEventCover(owner, a, await files(), "link");
    const ea = await coverOf(a);
    expect(await withdrawEvent(owner, a)).toEqual({ ok: true });
    expect((await coverOf(a)).coverPath).toBeNull();
    expect(await queued(a)).toEqual([ea.coverPath, ea.coverThumbPath].sort());

    const { id: b } = await pendingEvent(owner);
    await setEventCover(owner, b, await files(), "upload");
    const eb = await coverOf(b);
    expect((await rejectEvent(mod, b, "not suitable")).ok).toBe(true);
    expect([(await coverOf(b)).coverPath, (await coverOf(b)).coverOrigin]).toEqual([null, null]);
    expect(await queued(b)).toEqual([eb.coverPath, eb.coverThumbPath].sort());
  });

  it("running the cleanup queue deletes the stored files", async () => {
    const { id, owner } = await pendingEvent();
    await setEventCover(owner, id, await files(), "upload");
    expect((await filesOf(id)).length).toBe(2);
    await withdrawEvent(owner, id);
    expect((await filesOf(id)).length).toBe(2); // still there until the queue runs
    const result = await runCleanupTasks(500);
    expect(result.failed).toBe(0);
    expect(await filesOf(id)).toEqual([]);
    expect(await queued(id)).toEqual([]);
  });
});
