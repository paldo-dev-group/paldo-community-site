import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { auditLogs, events, profiles, recapPhotos, recapPosts, reports } from "@/lib/db/schema";
import { shareEvent } from "@/lib/events/service";
import { MAX_PHOTOS_PER_MEMBER_PER_EVENT, MAX_PHOTOS_PER_POST, RECAP_BUCKET } from "@/lib/media/recap";
import { getServablePhoto, listEventRecaps, recapCount } from "@/lib/recaps/queries";
import {
  MAX_POSTS_PER_MEMBER_PER_EVENT, addRecapPhoto, createRecapPost, deleteRecapPost, editRecapPost, removeRecapPhoto,
} from "@/lib/recaps/service";
import { MAX_OPEN_REPORTS_PER_MEMBER, createReport, listOpenReports, resolveReport } from "@/lib/reports/service";
import { Fixture, approveTest } from "./helpers";

const fx = new Fixture();
let mod: Awaited<ReturnType<Fixture["user"]>>;
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const files = async (eventId: string) => ((await admin.storage.from(RECAP_BUCKET).list(eventId, { limit: 1000 })).data ?? []).map((f) => f.name);

beforeAll(async () => { await fx.destination(); mod = await fx.user("moderator"); });
afterAll(async () => { await fx.cleanup(); });

const jpeg = (w = 300, h = 200) => sharp({ create: { width: w, height: h, channels: 3, background: "#3366cc" } }).jpeg().toBuffer();

/** A published event; `started` moves its start time into the past (approval itself needs a future start). */
async function publishedEvent(started: boolean) {
  const r = await shareEvent(await fx.user("member"), fx.event());
  if (!r.ok) throw new Error(r.error);
  fx.track(r.eventId);
  const a = await approveTest(mod, r.eventId, { announcement: "none" });
  if (!a.ok) throw new Error(a.error);
  if (started) await db.update(events).set({ startsAt: new Date(Date.now() - 3_600_000) }).where(eq(events.id, r.eventId));
  return r.eventId;
}

async function postWithPhoto(eventId: string, author: Awaited<ReturnType<Fixture["user"]>>) {
  const p = await createRecapPost(author, eventId, "Great night");
  if (!p.ok) throw new Error(p.error);
  const ph = await addRecapPhoto(author, p.postId, await jpeg(), "stage");
  if (!ph.ok) throw new Error(ph.error);
  return { postId: p.postId, photoId: ph.photoId };
}

describe("recap posts", () => {
  it("are refused before the event starts, and for unpublished events", async () => {
    const m = await fx.user("member");
    const early = await publishedEvent(false);
    expect(await createRecapPost(m, early, "too early")).toEqual({ ok: false, error: "not_open" });

    const started = await publishedEvent(true);
    expect((await createRecapPost(m, started, "ok")).ok).toBe(true);
    await db.update(events).set({ status: "unpublished" }).where(eq(events.id, started));
    expect(await createRecapPost(m, started, "ok")).toEqual({ ok: false, error: "not_open" });
  });

  it("validate text, cap posts per event, and deny suspended accounts", async () => {
    const m = await fx.user("member");
    const ev = await publishedEvent(true);
    expect(await createRecapPost(m, ev, "x".repeat(2001))).toEqual({ ok: false, error: "invalid" });
    expect(await createRecapPost({ ...m, accountStatus: "suspended" }, ev, "hi")).toEqual({ ok: false, error: "forbidden" });
    for (let i = 0; i < MAX_POSTS_PER_MEMBER_PER_EVENT; i++) expect((await createRecapPost(m, ev, `post ${i}`)).ok).toBe(true);
    expect(await createRecapPost(m, ev, "one too many")).toEqual({ ok: false, error: "limit" });
    expect(await createRecapPost(await fx.user("member"), ev, "someone else is fine")).toMatchObject({ ok: true });
  });

  it("can be edited and deleted only by their author; text is stored as plain text", async () => {
    const [a, b] = [await fx.user("member"), await fx.user("member")];
    const ev = await publishedEvent(true);
    const p = await createRecapPost(a, ev, "<script>alert(1)</script> hello");
    if (!p.ok) throw new Error(p.error);
    expect(await editRecapPost(b, p.postId, "hijack")).toEqual({ ok: false, error: "forbidden" });
    expect(await editRecapPost(a, p.postId, "edited")).toEqual({ ok: true });
    expect(await deleteRecapPost(b, p.postId)).toEqual({ ok: false, error: "forbidden" });
    expect(await deleteRecapPost(a, p.postId)).toEqual({ ok: true });
    expect(await editRecapPost(a, p.postId, "again")).toEqual({ ok: false, error: "not_found" });
    expect(await recapCount(ev)).toBe(0);
  });
});

describe("recap photos (private bucket)", () => {
  it("stores stripped WebP files that are not publicly reachable", async () => {
    const a = await fx.user("member");
    const ev = await publishedEvent(true);
    const p = await createRecapPost(a, ev, "with photo");
    if (!p.ok) throw new Error(p.error);
    const tagged = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#aa3366" } }).jpeg()
      .withExif({ IFD0: { Copyright: "owner-secret" }, IFD3: { GPSLatitudeRef: "N" } }).toBuffer();
    const r = await addRecapPhoto(a, p.postId, tagged, "  a   stage  ");
    if (!r.ok) throw new Error(r.error);

    const [row] = await db.select().from(recapPhotos).where(eq(recapPhotos.id, r.photoId));
    expect(row.altText).toBe("a stage");
    expect(row.storagePath.startsWith(`${ev}/`)).toBe(true);
    for (const path of [row.storagePath, row.thumbPath]) {
      const { data } = await admin.storage.from(RECAP_BUCKET).download(path);
      const bytes = Buffer.from(await data!.arrayBuffer());
      const meta = await sharp(bytes).metadata();
      expect(meta.format).toBe("webp");
      expect(meta.exif).toBeUndefined();
      expect(bytes.includes(Buffer.from("owner-secret"))).toBe(false);
      // The public URL must not work for a private bucket.
      const pub = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${RECAP_BUCKET}/${path}`);
      expect(pub.status).not.toBe(200);
      // A signed link does work (this is how members view it, through the route handler).
      const { data: signed } = await admin.storage.from(RECAP_BUCKET).createSignedUrl(path, 30);
      expect((await fetch(signed!.signedUrl)).status).toBe(200);
    }
  });

  it("rejects wrong files and photos for someone else's or a missing post", async () => {
    const [a, b] = [await fx.user("member"), await fx.user("member")];
    const ev = await publishedEvent(true);
    const p = await createRecapPost(a, ev, "mine");
    if (!p.ok) throw new Error(p.error);
    expect(await addRecapPhoto(a, p.postId, Buffer.from("<svg onload=alert(1)>"), null)).toEqual({ ok: false, error: "bad_type" });
    expect(await addRecapPhoto(a, p.postId, Buffer.alloc(0), null)).toEqual({ ok: false, error: "empty" });
    expect(await addRecapPhoto(b, p.postId, await jpeg(), null)).toEqual({ ok: false, error: "forbidden" });
    expect(await addRecapPhoto(a, "00000000-0000-4000-8000-000000000000", await jpeg(), null)).toEqual({ ok: false, error: "not_found" });
    expect(await files(ev)).toEqual([]); // nothing was stored for any refusal
  });

  it("enforces 10 per post and 30 per member per event, leaving no orphan files", async () => {
    const a = await fx.user("member");
    const ev = await publishedEvent(true);
    const posts: string[] = [];
    for (let i = 0; i < 4; i++) {
      const p = await createRecapPost(a, ev, `p${i}`);
      if (!p.ok) throw new Error(p.error);
      posts.push(p.postId);
    }
    const fake = (postId: string) => ({ postId, storagePath: "x/fake-2048.webp", thumbPath: "x/fake-480.webp", width: 100, height: 100 });
    // Fill three posts to 10 each: 30 photos in total.
    for (const postId of posts.slice(0, 3)) {
      await db.insert(recapPhotos).values(Array.from({ length: MAX_PHOTOS_PER_POST }, () => fake(postId)));
    }
    expect(await addRecapPhoto(a, posts[0], await jpeg(), null)).toEqual({ ok: false, error: "limit" }); // 11th in a post
    expect(await addRecapPhoto(a, posts[3], await jpeg(), null)).toEqual({ ok: false, error: "limit" }); // 31st for the member
    expect(MAX_PHOTOS_PER_MEMBER_PER_EVENT).toBe(30);
    expect(await files(ev)).toEqual([]); // refused uploads clean up after themselves

    // Over a limit is decided BEFORE any image work: garbage bytes get "limit", not "bad_type".
    expect(await addRecapPhoto(a, posts[0], Buffer.from("definitely not an image"), null)).toEqual({ ok: false, error: "limit" });
  });

  it("refuses closed events before doing any image work", async () => {
    const a = await fx.user("member");
    const ev = await publishedEvent(true);
    const p = await createRecapPost(a, ev, "soon closed");
    if (!p.ok) throw new Error(p.error);
    await db.update(events).set({ status: "unpublished" }).where(eq(events.id, ev));
    expect(await addRecapPhoto(a, p.postId, Buffer.from("not an image"), null)).toEqual({ ok: false, error: "not_open" });
  });

  it("re-checks the account under the lock, so a member suspended mid-request can't commit", async () => {
    const a = await fx.user("member");
    const ev = await publishedEvent(true);
    const p = await createRecapPost(a, ev, "before suspension");
    if (!p.ok) throw new Error(p.error);
    await db.update(profiles).set({ accountStatus: "suspended" }).where(eq(profiles.id, a.id));
    // `a` still says "active": this is the stale object a request would be holding.
    expect(await createRecapPost(a, ev, "after suspension")).toEqual({ ok: false, error: "forbidden" });
    expect(await addRecapPhoto(a, p.postId, await jpeg(), null)).toEqual({ ok: false, error: "forbidden" });
    expect(await createReport(a, { entityType: "recap_post", entityId: p.postId, reason: "spam" })).toEqual({ ok: false, error: "forbidden" });
    expect(await files(ev)).toEqual([]);
  });

  it("never exceeds 10 per post when uploads race", async () => {
    const a = await fx.user("member");
    const ev = await publishedEvent(true);
    const p = await createRecapPost(a, ev, "race");
    if (!p.ok) throw new Error(p.error);
    const img = await jpeg(120, 90);
    const results = await Promise.all(Array.from({ length: 13 }, () => addRecapPhoto(a, p.postId, img, null)));
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    expect(results.filter((r) => !r.ok && r.error === "limit")).toHaveLength(3);
    expect(await files(ev)).toHaveLength(20); // 10 photos x 2 sizes, and nothing left over from the 3 refusals
  });

  it("deleting a photo or a post removes the files", async () => {
    const [a, b] = [await fx.user("member"), await fx.user("member")];
    const ev = await publishedEvent(true);
    const one = await postWithPhoto(ev, a);
    expect(await files(ev)).toHaveLength(2);
    expect(await removeRecapPhoto(b, one.photoId)).toEqual({ ok: false, error: "forbidden" });
    expect(await removeRecapPhoto(a, one.photoId)).toEqual({ ok: true });
    expect(await files(ev)).toHaveLength(0);
    expect(await removeRecapPhoto(a, one.photoId)).toEqual({ ok: false, error: "not_found" });

    const two = await postWithPhoto(ev, a);
    await addRecapPhoto(a, two.postId, await jpeg(), null);
    expect(await files(ev)).toHaveLength(4);
    expect(await deleteRecapPost(a, two.postId)).toEqual({ ok: true });
    expect(await files(ev)).toHaveLength(0);
    expect(await getServablePhoto(two.photoId, { role: "moderator" })).toBeNull(); // deleted is gone for everyone
  });
});

describe("what members see", () => {
  it("excludes hidden posts and photos, and posts by suspended authors", async () => {
    const [a, b] = [await fx.user("member"), await fx.user("member")];
    const ev = await publishedEvent(true);
    const first = await postWithPhoto(ev, a);
    const second = await postWithPhoto(ev, b);
    expect((await listEventRecaps(ev)).map((p) => p.id).sort()).toEqual([first.postId, second.postId].sort());

    await db.update(recapPhotos).set({ status: "hidden" }).where(eq(recapPhotos.id, first.photoId));
    const afterHide = await listEventRecaps(ev);
    expect(afterHide.find((p) => p.id === first.postId)?.photos).toEqual([]);
    expect(await getServablePhoto(first.photoId, { role: "member" })).toBeNull();
    expect(await getServablePhoto(first.photoId, { role: "moderator" })).not.toBeNull(); // moderators review reported items

    await db.update(profiles).set({ accountStatus: "suspended" }).where(eq(profiles.id, b.id));
    expect((await listEventRecaps(ev)).some((p) => p.id === second.postId)).toBe(false);
    expect(await getServablePhoto(second.photoId, { role: "member" })).toBeNull();
    expect(await recapCount(ev)).toBe(1);
  });

  it("stops serving photos when the event is unpublished", async () => {
    const a = await fx.user("member");
    const ev = await publishedEvent(true);
    const one = await postWithPhoto(ev, a);
    expect(await getServablePhoto(one.photoId, { role: "member" })).not.toBeNull();
    await db.update(events).set({ status: "unpublished" }).where(eq(events.id, ev));
    expect(await getServablePhoto(one.photoId, { role: "member" })).toBeNull();
  });
});

describe("reports and takedown", () => {
  it("lets a member report once per item; moderators hide it and every view drops it", async () => {
    const [author, r1, r2] = [await fx.user("member"), await fx.user("member"), await fx.user("member")];
    const ev = await publishedEvent(true);
    const one = await postWithPhoto(ev, author);

    expect(await createReport(r1, { entityType: "recap_photo", entityId: one.photoId, reason: "i_am_in_this_photo", details: "that's me" })).toEqual({ ok: true });
    expect(await createReport(r1, { entityType: "recap_photo", entityId: one.photoId, reason: "spam" })).toEqual({ ok: true }); // repeat: silently one
    expect(await createReport(r2, { entityType: "recap_photo", entityId: one.photoId, reason: "inappropriate" })).toEqual({ ok: true });
    expect(await db.select().from(reports).where(eq(reports.entityId, one.photoId))).toHaveLength(2);

    const queue = await listOpenReports(mod);
    const mine = queue.find((q) => q.reporter.username === r1.username);
    expect(mine).toMatchObject({ reason: "i_am_in_this_photo", details: "that's me" });
    expect(mine?.target).toMatchObject({ kind: "recap_photo", photoId: one.photoId, eventSlug: expect.any(String) });
    expect(await listOpenReports(r1)).toEqual([]); // the queue is for moderators

    expect(await resolveReport(r1, mine!.id, "hide")).toEqual({ ok: false, error: "forbidden" });
    expect(await resolveReport(mod, mine!.id, "hide")).toEqual({ ok: true });

    // The photo is hidden everywhere, the other open report on it is closed too, and it was audited.
    const [photo] = await db.select().from(recapPhotos).where(eq(recapPhotos.id, one.photoId));
    expect(photo.status).toBe("hidden");
    expect(await getServablePhoto(one.photoId, { role: "member" })).toBeNull();
    expect((await listEventRecaps(ev)).find((p) => p.id === one.postId)?.photos).toEqual([]);
    expect((await db.select().from(reports).where(eq(reports.entityId, one.photoId))).every((x) => x.status === "actioned")).toBe(true);
    const audit = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, one.photoId), eq(auditLogs.action, "recap.photo_hidden")));
    expect(audit).toHaveLength(1);
    expect(audit[0].actorId).toBe(mod.id);
    expect(await resolveReport(mod, mine!.id, "hide")).toEqual({ ok: false, error: "wrong_status" });
  });

  it("hides a whole post, or dismisses a report and leaves the content alone", async () => {
    const [author, r1] = [await fx.user("member"), await fx.user("member")];
    const ev = await publishedEvent(true);
    const a = await postWithPhoto(ev, author);
    const b = await postWithPhoto(ev, author);

    await createReport(r1, { entityType: "recap_post", entityId: a.postId, reason: "spam" });
    await createReport(r1, { entityType: "recap_post", entityId: b.postId, reason: "other" });
    const open = await listOpenReports(mod);
    const ra = open.find((o) => o.entityId === a.postId)!;
    const rb = open.find((o) => o.entityId === b.postId)!;

    expect(await resolveReport(mod, ra.id, "hide")).toEqual({ ok: true });
    expect(await resolveReport(mod, rb.id, "dismiss")).toEqual({ ok: true });
    const ids = (await listEventRecaps(ev)).map((p) => p.id);
    expect(ids).toEqual([b.postId]); // dismissed report: post stays; hidden post is gone
    expect((await db.select().from(recapPosts).where(eq(recapPosts.id, a.postId)))[0].status).toBe("hidden");
    expect((await db.select().from(reports).where(eq(reports.id, rb.id)))[0]).toMatchObject({ status: "dismissed", handledBy: mod.id });
  });

  it("closes a report without a false 'hidden' audit entry when the author already deleted the content", async () => {
    const [author, r1] = [await fx.user("member"), await fx.user("member")];
    const ev = await publishedEvent(true);
    const one = await postWithPhoto(ev, author);
    await createReport(r1, { entityType: "recap_post", entityId: one.postId, reason: "inappropriate" });
    const report = (await listOpenReports(mod)).find((o) => o.entityId === one.postId)!;

    expect(await deleteRecapPost(author, one.postId)).toEqual({ ok: true }); // evidence goes away before the moderator acts
    expect(await resolveReport(mod, report.id, "hide")).toEqual({ ok: true });

    expect((await db.select().from(reports).where(eq(reports.id, report.id)))[0]).toMatchObject({ status: "dismissed", handledBy: mod.id });
    expect(await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, one.postId), eq(auditLogs.action, "recap.post_hidden")))).toHaveLength(0);
    expect(await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, report.id), eq(auditLogs.action, "report.closed_target_gone")))).toHaveLength(1);
    expect((await db.select().from(recapPosts).where(eq(recapPosts.id, one.postId)))[0].status).toBe("deleted"); // not resurrected as "hidden"
  });

  it("refuses reports on missing or non-matching targets, bad reasons, and caps open reports", async () => {
    const [author, r1] = [await fx.user("member"), await fx.user("member")];
    const ev = await publishedEvent(true);
    const one = await postWithPhoto(ev, author);

    expect(await createReport(r1, { entityType: "recap_post", entityId: "00000000-0000-4000-8000-000000000000", reason: "spam" })).toEqual({ ok: false, error: "not_found" });
    expect(await createReport(r1, { entityType: "recap_photo", entityId: one.postId, reason: "spam" })).toEqual({ ok: false, error: "not_found" }); // a post id is not a photo id
    // @ts-expect-error -- a reason outside the list must be refused at runtime too
    expect(await createReport(r1, { entityType: "recap_post", entityId: one.postId, reason: "bogus" })).toEqual({ ok: false, error: "invalid" });
    expect(await createReport(r1, { entityType: "recap_post", entityId: one.postId, reason: "spam", details: "x".repeat(501) })).toEqual({ ok: false, error: "invalid" });
    expect(await createReport({ ...r1, accountStatus: "suspended" }, { entityType: "recap_post", entityId: one.postId, reason: "spam" })).toEqual({ ok: false, error: "forbidden" });

    await db.insert(reports).values(Array.from({ length: MAX_OPEN_REPORTS_PER_MEMBER }, () => ({
      reporterId: r1.id, entityType: "recap_post" as const, entityId: crypto.randomUUID(), reason: "spam" as const,
    })));
    expect(await createReport(r1, { entityType: "recap_post", entityId: one.postId, reason: "spam" })).toEqual({ ok: false, error: "limit" });
  });
});
