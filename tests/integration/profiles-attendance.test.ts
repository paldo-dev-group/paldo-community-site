import { eq } from "drizzle-orm";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { attendanceCounts, getMyAttendance, listAttendees, listCancelledGoing, setAttendance } from "@/lib/attendance/service";
import { db } from "@/lib/db/client";
import { eventAttendance, events, profileSocialLinks, profiles } from "@/lib/db/schema";
import { shareEvent } from "@/lib/events/service";
import { avatarPublicUrl } from "@/lib/media/avatar";
import { cancelEvent } from "@/lib/moderation/service";
import { addSocialLink, listSocialLinks, moveSocialLink, removeAvatar, removeSocialLink, setAvatar, updateProfileDetails } from "@/lib/profiles/service";
import { parseProfileEdit } from "@/lib/validation/profile";
import { Fixture, approveTest } from "./helpers";

const fx = new Fixture();
let mod: Awaited<ReturnType<Fixture["user"]>>;

beforeAll(async () => { await fx.destination(); mod = await fx.user("moderator"); });
afterAll(async () => { await fx.cleanup(); });

const fresh = async (p: Awaited<ReturnType<Fixture["user"]>>) => (await db.select().from(profiles).where(eq(profiles.id, p.id)))[0];

async function publishedEvent(overrides = {}) {
  const r = await shareEvent(await fx.user("member"), fx.event(overrides));
  if (!r.ok) throw new Error(r.error);
  fx.track(r.eventId);
  const a = await approveTest(mod, r.eventId, { announcement: "none" });
  if (!a.ok) throw new Error(a.error);
  return r.eventId;
}

describe("profile details", () => {
  it("saves validated details and denies suspended accounts", async () => {
    const m = await fx.user("member");
    const parsed = parseProfileEdit({ displayName: "  Jane   Dev ", headline: "Dev", bio: "Hi", location: "Cebu", skills: "TypeScript, react, typescript", openTo: ["mentoring", "bogus"], visibility: "public" });
    if (!parsed.ok) throw new Error("invalid");
    expect(await updateProfileDetails(m, parsed.data)).toEqual({ ok: true });
    const row = await fresh(m);
    expect(row).toMatchObject({ displayName: "Jane Dev", skills: ["TypeScript", "react"], openTo: ["mentoring"], visibility: "public" });

    const s = await fx.user("member", { accountStatus: "suspended" });
    expect((await updateProfileDetails(s, parsed.data)).ok).toBe(false);
  });
});

describe("social links", () => {
  it("detects platforms on the server and rejects bad or duplicate links", async () => {
    const m = await fx.user("member");
    expect(await addSocialLink(m, "https://github.com/jane")).toEqual({ ok: true });
    expect(await addSocialLink(m, "https://github.com.evil.example/jane")).toEqual({ ok: true });
    expect(await addSocialLink(m, "www.github.com/Jane/")).toEqual({ ok: false, error: "duplicate" });
    expect(await addSocialLink(m, "javascript:alert(1)")).toMatchObject({ ok: false, error: "invalid" });
    expect(await addSocialLink(m, "http://github.com/x")).toMatchObject({ ok: false, error: "invalid" });
    const links = await listSocialLinks(m.id);
    expect(links.map((l) => l.platform)).toEqual(["github", "website"]);
  });

  it("allows at most 10 links even under concurrent adds", async () => {
    const m = await fx.user("member");
    const results = await Promise.all(Array.from({ length: 14 }, (_, i) => addSocialLink(m, `https://example${i}.com/me`)));
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.error === "limit")).toBe(true);
    expect(await listSocialLinks(m.id)).toHaveLength(10);
  });

  it("reorders, removes, and only touches the owner's own links", async () => {
    const a = await fx.user("member");
    const b = await fx.user("member");
    for (const u of ["https://github.com/a", "https://gitlab.com/a", "https://dev.to/a"]) await addSocialLink(a, u);
    const [l1, l2, l3] = await listSocialLinks(a.id);

    expect(await moveSocialLink(a, l3.id, "up")).toEqual({ ok: true });
    expect((await listSocialLinks(a.id)).map((l) => l.id)).toEqual([l1.id, l3.id, l2.id]);
    expect(await moveSocialLink(a, l1.id, "up")).toEqual({ ok: true }); // already first: no-op
    expect((await listSocialLinks(a.id)).map((l) => l.id)).toEqual([l1.id, l3.id, l2.id]);

    expect(await removeSocialLink(b, l1.id)).toEqual({ ok: false, error: "not_found" }); // someone else's link
    expect(await moveSocialLink(b, l1.id, "down")).toEqual({ ok: false, error: "not_found" });
    expect(await removeSocialLink(a, l1.id)).toEqual({ ok: true });
    expect(await db.select().from(profileSocialLinks).where(eq(profileSocialLinks.id, l1.id))).toHaveLength(0);
  });
});

describe("avatar upload (dev Storage)", () => {
  const photo = () => sharp({ create: { width: 700, height: 500, channels: 3, background: "#3366cc" } })
    .jpeg().withExif({ IFD0: { Copyright: "owner-secret" }, IFD3: { GPSLatitudeRef: "N" } }).toBuffer();
  const get = (path: string, size: "large" | "small") => fetch(avatarPublicUrl(path, size));
  // Deletion is verified in Storage itself: the public CDN may keep serving a deleted file for a while.
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const stored = async (userId: string) => ((await admin.storage.from("avatars").list(userId)).data ?? []).map((f) => f.name).sort();

  it("stores stripped 512/128 WebP files and deletes the old ones when replaced or removed", async () => {
    const m = await fx.user("member");
    expect(await setAvatar(m, await photo())).toEqual({ ok: true });
    const first = (await fresh(m)).avatarPath!;
    expect(first.startsWith(`${m.id}/`)).toBe(true);

    const big = await get(first, "large");
    expect(big.status).toBe(200);
    expect(big.headers.get("content-type")).toContain("image/webp");
    const bytes = Buffer.from(await big.arrayBuffer());
    expect((await sharp(bytes).metadata())).toMatchObject({ width: 512, height: 512, format: "webp" });
    expect((await sharp(bytes).metadata()).exif).toBeUndefined();
    expect(bytes.includes(Buffer.from("owner-secret"))).toBe(false);
    expect((await get(first, "small")).status).toBe(200);

    expect(await setAvatar(m, await photo())).toEqual({ ok: true });
    const second = (await fresh(m)).avatarPath!;
    expect(second).not.toBe(first);
    expect(await stored(m.id)).toEqual([`${second.split("/")[1]}-128.webp`, `${second.split("/")[1]}-512.webp`]); // old files deleted
    expect((await get(second, "large")).status).toBe(200);

    expect(await removeAvatar(m)).toEqual({ ok: true });
    expect((await fresh(m)).avatarPath).toBeNull();
    expect(await stored(m.id)).toEqual([]);
  });

  it("rejects non-images and leaves the profile unchanged", async () => {
    const m = await fx.user("member");
    expect(await setAvatar(m, Buffer.from("<svg onload=alert(1)>"))).toEqual({ ok: false, error: "bad_type" });
    expect((await fresh(m)).avatarPath).toBeNull();
    const s = await fx.user("member", { accountStatus: "suspended" });
    expect(await setAvatar(s, await photo())).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("attendance", () => {
  it("keeps one row per member when answers change, and can be cleared", async () => {
    const eventId = await publishedEvent();
    const m = await fx.user("member");
    expect(await setAttendance(m, eventId, "going")).toEqual({ ok: true, status: "going" });
    expect(await setAttendance(m, eventId, "not_going")).toEqual({ ok: true, status: "not_going" });
    expect(await db.select().from(eventAttendance).where(eq(eventAttendance.eventId, eventId))).toHaveLength(1);
    expect(await getMyAttendance(eventId, m.id)).toBe("not_going");
    expect(await setAttendance(m, eventId, null)).toEqual({ ok: true, status: null });
    expect(await getMyAttendance(eventId, m.id)).toBeNull();
  });

  it("handles concurrent clicks from the same member and counts correctly", async () => {
    const eventId = await publishedEvent();
    const m = await fx.user("member");
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => setAttendance(m, eventId, i % 2 ? "going" : "not_going")));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await db.select().from(eventAttendance).where(eq(eventAttendance.eventId, eventId))).toHaveLength(1);

    const others = await Promise.all([fx.user("member"), fx.user("member"), fx.user("member")]);
    await Promise.all(others.map((u, i) => setAttendance(u, eventId, i === 0 ? "not_going" : "going")));
    await setAttendance(m, eventId, "going");
    expect(await attendanceCounts(eventId)).toEqual({ going: 3, notGoing: 1 });
  });

  it("only allows published events that have not ended", async () => {
    const m = await fx.user("member");
    const ended = await publishedEvent();
    await db.update(events).set({ startsAt: new Date(Date.now() - 6 * 3_600_000) }).where(eq(events.id, ended));
    expect(await setAttendance(m, ended, "going")).toEqual({ ok: false, error: "not_open" });

    const cancelled = await publishedEvent();
    await cancelEvent(mod, cancelled, "weather");
    expect(await setAttendance(m, cancelled, "going")).toEqual({ ok: false, error: "not_open" });

    const pending = await shareEvent(await fx.user("member"), fx.event());
    if (!pending.ok) throw new Error(pending.error);
    fx.track(pending.eventId);
    expect(await setAttendance(m, pending.eventId, "going")).toEqual({ ok: false, error: "not_open" });
    expect(await setAttendance(m, "00000000-0000-4000-8000-000000000000", "going")).toEqual({ ok: false, error: "not_found" });
    const s = await fx.user("member", { accountStatus: "suspended" });
    expect(await setAttendance(s, await publishedEvent(), "going")).toEqual({ ok: false, error: "forbidden" });
  });

  it("drops suspended members from lists and counts, and exposes only public profile fields", async () => {
    const eventId = await publishedEvent();
    const a = await fx.user("member");
    const b = await fx.user("member");
    await setAttendance(a, eventId, "going");
    await setAttendance(b, eventId, "going");
    await db.update(profiles).set({ accountStatus: "suspended" }).where(eq(profiles.id, b.id));
    expect(await attendanceCounts(eventId)).toEqual({ going: 1, notGoing: 0 });
    const list = await listAttendees(eventId);
    expect(list.map((x) => x.username)).toEqual([a.username]);
    expect(Object.keys(list[0]).sort()).toEqual(["avatarPath", "displayName", "oauthAvatarUrl", "status", "username"]);
  });

  it("tells members when an event they were going to is cancelled", async () => {
    const eventId = await publishedEvent();
    const m = await fx.user("member");
    await setAttendance(m, eventId, "going");
    expect(await listCancelledGoing(m.id)).toEqual([]);
    await cancelEvent(mod, eventId, "venue");
    expect((await listCancelledGoing(m.id)).map((e) => e.id)).toEqual([eventId]);
  });
});
