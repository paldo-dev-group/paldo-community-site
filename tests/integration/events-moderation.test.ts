import { createClient } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPendingNewEventJob, markJobPosted, skipJob } from "@/lib/announcements/service";
import { db } from "@/lib/db/client";
import { auditLogs, eventRevisions, events } from "@/lib/db/schema";
import { editEvent, expirePendingEvents, LIMITS, shareEvent, withdrawEvent } from "@/lib/events/service";
import {
  approveRevision, cancelEvent, publishEventDirectly, rejectEvent, rejectRevision,
  requestChanges, restoreEvent, unpublishEvent,
} from "@/lib/moderation/service";
import { Fixture, approveTest } from "./helpers";

const fx = new Fixture();
let member: Awaited<ReturnType<Fixture["user"]>>;
let mod: Awaited<ReturnType<Fixture["user"]>>;
let mod2: Awaited<ReturnType<Fixture["user"]>>;

beforeAll(async () => {
  await fx.destination();
  member = await fx.user("member");
  mod = await fx.user("moderator");
  mod2 = await fx.user("moderator");
});
afterAll(async () => { await fx.cleanup(); });

async function share(actor?: typeof member, overrides = {}) {
  // A fresh member per share keeps tests independent of the per-member daily limit.
  const r = await shareEvent(actor ?? (await fx.user("member")), fx.event(overrides));
  if (!r.ok) throw new Error(`share failed: ${r.error}`);
  fx.track(r.eventId);
  return r.eventId;
}
const statusOf = async (id: string) => (await db.select().from(events).where(eq(events.id, id)))[0];

describe("sharing", () => {
  it("creates a pending event with no announcement job", async () => {
    const author = await fx.user("member");
    const id = await share(author);
    expect((await statusOf(id)).status).toBe("pending_review");
    expect(await fx.jobs(id)).toHaveLength(0);
  });

  it("enforces the pending limit per member", async () => {
    const author = await fx.user("member");
    for (let i = 0; i < LIMITS.maxPending; i++) await share(author);
    const r = await shareEvent(author, fx.event());
    expect(r).toEqual({ ok: false, error: "pending_limit" });
  });

  it("flags a duplicate link without blocking", async () => {
    const author = await fx.user("member");
    const first = fx.event();
    const a = await shareEvent(author, first); if (a.ok) fx.track(a.eventId);
    const other = await fx.user("member");
    const b = await shareEvent(other, { ...fx.event(), url: first.url, canonicalUrl: first.canonicalUrl });
    expect(b.ok && b.duplicates.map((d) => d.reason)).toEqual(["same_link"]);
    if (b.ok) fx.track(b.eventId);
  });

  it("lets only the owner withdraw, and only while pending", async () => {
    const author = await fx.user("member");
    const id = await share(author);
    expect(await withdrawEvent(member, id)).toEqual({ ok: false, error: "forbidden" });
    expect(await withdrawEvent(author, id)).toEqual({ ok: true });
    expect((await statusOf(id)).status).toBe("withdrawn");
    expect(await withdrawEvent(author, id)).toEqual({ ok: false, error: "wrong_status" });
  });

  it("rejects suspended accounts", async () => {
    const s = await fx.user("member", { accountStatus: "suspended" });
    expect(await shareEvent(s, fx.event())).toEqual({ ok: false, error: "forbidden" });
  });

  it("expires pending events whose start has passed", async () => {
    const author = await fx.user("member");
    const id = await share(author);
    await db.update(events).set({ startsAt: new Date(Date.now() - 3_600_000) }).where(eq(events.id, id));
    expect(await expirePendingEvents()).toBeGreaterThanOrEqual(1);
    expect((await statusOf(id)).status).toBe("expired");
  });
});

describe("approval and announcement jobs", () => {
  it("publishes and creates exactly one job in the same step", async () => {
    const id = await share();
    const r = await approveTest(mod, id, { announcement: "announce_now" });
    expect(r).toEqual({ ok: true, jobsCreated: 1 });
    const e = await statusOf(id);
    expect(e.status).toBe("published");
    expect(e.publishedAt).not.toBeNull();
    const jobs = await fx.jobs(id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].type).toBe("new_event");
    expect(jobs[0].status).toBe("pending");
    expect(jobs[0].payloadText).toContain(`/events/${e.slug}`);
  });

  it("lets a moderator find the pending announcement for an approved event, with a WhatsApp link", async () => {
    const id = await share();
    await approveTest(mod, id, { announcement: "announce_now" });
    const e = await statusOf(id);
    const job = await getPendingNewEventJob(mod, id);
    expect(job).not.toBeNull();
    expect(job!.type).toBe("new_event");
    expect(job!.shareUrl).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(decodeURIComponent(job!.shareUrl)).toContain(`/events/${e.slug}`);
    // Members cannot see it, and once marked posted it is no longer pending.
    expect(await getPendingNewEventJob(member, id)).toBeNull();
    expect((await markJobPosted(mod, job!.id)).ok).toBe(true);
    expect(await getPendingNewEventJob(mod, id)).toBeNull();
  });

  it("creates no job for 'none' or 'digest'", async () => {
    for (const decision of ["none", "digest"] as const) {
      const id = await share();
      expect(await approveTest(mod, id, { announcement: decision })).toEqual({ ok: true, jobsCreated: 0 });
      expect(await fx.jobs(id)).toHaveLength(0);
    }
  });

  it("is idempotent: repeated and concurrent approvals yield one job", async () => {
    const id = await share();
    const results = await Promise.all([
      approveTest(mod, id, { announcement: "announce_now" }),
      approveTest(mod2, id, { announcement: "announce_now" }),
      approveTest(mod, id, { announcement: "announce_now" }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.error === "wrong_status")).toBe(true);
    expect(await fx.jobs(id)).toHaveLength(1);
  });

  it("refuses to approve content that changed after the moderator opened it", async () => {
    const author = await fx.user("member");
    const id = await share(author);
    const seen = (await statusOf(id)).updatedAt; // what the moderator's page showed
    await new Promise((r) => setTimeout(r, 15));
    const swapped = fx.event({ title: "Swapped title" });
    expect((await editEvent(author, id, swapped)).ok).toBe(true);

    const { approveEvent } = await import("@/lib/moderation/service");
    expect(await approveEvent(mod, id, { announcement: "announce_now", expectedUpdatedAt: seen })).toEqual({ ok: false, error: "conflict" });
    expect((await statusOf(id)).status).toBe("pending_review");
    expect(await fx.jobs(id)).toHaveLength(0);
    // after re-reviewing the latest version, approval works
    expect((await approveTest(mod, id, { announcement: "none" })).ok).toBe(true);
  });

  it("refuses approval after the start time", async () => {
    const id = await share();
    expect(await approveTest(mod, id, { announcement: "none", now: new Date(Date.now() + 30 * 86_400_000) }))
      .toEqual({ ok: false, error: "event_started" });
  });

  it("blocks self-approval while another moderator exists", async () => {
    const id = await share(mod);
    expect(await approveTest(mod, id, { announcement: "none" })).toEqual({ ok: false, error: "self_approval" });
    expect((await approveTest(mod2, id, { announcement: "none" })).ok).toBe(true);
  });

  it("requires a reason to reject or request changes, and records the review", async () => {
    const id = await share();
    expect(await rejectEvent(mod, id, "")).toEqual({ ok: false, error: "reason_required" });
    expect((await requestChanges(mod, id, "Please add the venue")).ok).toBe(true);
    expect((await statusOf(id)).status).toBe("changes_requested");
    const id2 = await share();
    expect((await rejectEvent(mod, id2, "Not tech related")).ok).toBe(true);
    expect((await statusOf(id2)).status).toBe("rejected");
    expect(await fx.jobs(id2)).toHaveLength(0);
  });

  it("resubmits after the owner edits changes_requested", async () => {
    const author = await fx.user("member");
    const id = await share(author);
    await requestChanges(mod, id, "Fix the title");
    const r = await editEvent(author, id, fx.event({ title: "Better title" }));
    expect(r.ok && r.outcome).toBe("resubmitted");
    expect((await statusOf(id)).status).toBe("pending_review");
  });
});

describe("permissions", () => {
  it("denies moderation to members and suspended moderators", async () => {
    const id = await share();
    expect(await approveTest(member, id, { announcement: "none" })).toEqual({ ok: false, error: "forbidden" });
    const bad = await fx.user("moderator", { accountStatus: "suspended" });
    expect(await approveTest(bad, id, { announcement: "none" })).toEqual({ ok: false, error: "forbidden" });
    expect(await rejectEvent(member, id, "nope nope")).toEqual({ ok: false, error: "forbidden" });
    expect((await statusOf(id)).status).toBe("pending_review");
  });

  it("denies direct publishing without rights, allows moderators and the publish flag", async () => {
    expect(await publishEventDirectly(member, fx.event())).toEqual({ ok: false, error: "forbidden" });
    const m = await publishEventDirectly(mod, fx.event(), { announcement: "announce_now" });
    expect(m.ok && m.jobsCreated).toBe(1);
    if (m.ok) fx.track(m.eventId);
    const trusted = await fx.user("member", { canPublishDirectly: true });
    const t = await publishEventDirectly(trusted, fx.event({ announceRequested: true }));
    expect(t.ok && t.jobsCreated).toBe(1); // lands in the share queue; a moderator still posts or skips
    if (t.ok) fx.track(t.eventId);
    // Members no longer opt out of announcements: a trusted publisher's event is always announced.
    const quiet = await publishEventDirectly(trusted, fx.event({ announceRequested: false }));
    expect(quiet.ok && quiet.jobsCreated).toBe(1);
    if (quiet.ok) fx.track(quiet.eventId);
  });

  it("denies the share queue to members", async () => {
    const id = await share();
    await approveTest(mod, id, { announcement: "announce_now" });
    const [job] = await fx.jobs(id);
    expect(await markJobPosted(member, job.id)).toEqual({ ok: false, error: "forbidden" });
    expect(await skipJob(member, job.id, "x")).toEqual({ ok: false, error: "forbidden" });
    expect((await markJobPosted(mod, job.id)).ok).toBe(true);
    expect(await markJobPosted(mod, job.id)).toEqual({ ok: false, error: "not_pending" });
    const [after] = await fx.jobs(id);
    expect(after.status).toBe("posted_manually");
    expect(after.postedBy).toBe(mod.id);
  });
});

describe("edits of published events", () => {
  async function published() {
    const author = await fx.user("member");
    const id = await share(author);
    await approveTest(mod, id, { announcement: "announce_now" });
    return { author, id, original: await statusOf(id) };
  }

  it("turns a member's material edit into a pending revision and leaves the live event alone", async () => {
    const { author, id, original } = await published();
    const r = await editEvent(author, id, fx.event({ title: "Totally new title", url: "https://evil.example.com/x", canonicalUrl: "https://evil.example.com/x" }));
    expect(r.ok && r.outcome).toBe("revision_created");
    const live = await statusOf(id);
    expect(live.title).toBe(original.title);
    expect(live.url).toBe(original.url);
    // a second material edit while one is pending is refused
    expect(await editEvent(author, id, fx.event({ title: "Another" }))).toMatchObject({ ok: false, error: "revision_pending" });
  });

  it("applies attribution preferences immediately but sends a note change for review", async () => {
    const { author, id, original } = await published();
    const same = fx.event({ url: original.url, canonicalUrl: original.canonicalUrl, title: original.title, startsAt: original.startsAt, endsAt: original.endsAt, timezone: original.timezone, format: original.format, location: original.location, note: original.note, showAttribution: false });
    const r = await editEvent(author, id, same);
    expect(r.ok && r.outcome).toBe("updated");
    expect((await statusOf(id)).showAttribution).toBe(false);

    const withNote = await editEvent(author, id, { ...same, note: "Sneaky https://evil.example.com note" });
    expect(withNote.ok && withNote.outcome).toBe("revision_created");
    expect((await statusOf(id)).note).toBe(original.note); // live note unchanged until approved
  });

  it("a refused edit writes nothing", async () => {
    const { author, id, original } = await published();
    await editEvent(author, id, fx.event({ title: "First pending change" }));
    const second = await editEvent(author, id, fx.event({ title: "Second change", showAttribution: !original.showAttribution }));
    expect(second).toMatchObject({ ok: false, error: "revision_pending" });
    expect((await statusOf(id)).showAttribution).toBe(original.showAttribution);
  });

  it("a direct edit supersedes a waiting member edit so it cannot overwrite it later", async () => {
    const { author, id } = await published();
    await editEvent(author, id, fx.event({ title: "Member proposal" }));
    const [rev] = await db.select().from(eventRevisions).where(eq(eventRevisions.eventId, id));
    expect((await editEvent(mod, id, fx.event({ title: "Moderator wins" }))).ok).toBe(true);
    expect(await approveRevision(mod, rev.id, { announcement: "none" })).toEqual({ ok: false, error: "wrong_status" });
    expect((await statusOf(id)).title).toBe("Moderator wins");
    // a moderator editing does not change the sharer's own preferences
    expect((await statusOf(id)).showAttribution).toBe(true);
    const [after] = await db.select().from(eventRevisions).where(eq(eventRevisions.id, rev.id));
    expect(after.status).toBe("rejected");
  });

  it("a save with no real change keeps a waiting member edit", async () => {
    const { author, id, original } = await published();
    await editEvent(author, id, fx.event({ title: "Member proposal" }));
    const unchanged = fx.event({ url: original.url, canonicalUrl: original.canonicalUrl, title: original.title, startsAt: original.startsAt, endsAt: original.endsAt, timezone: original.timezone, format: original.format, location: original.location, note: original.note });
    expect((await editEvent(mod, id, unchanged)).ok).toBe(true);
    const [rev] = await db.select().from(eventRevisions).where(eq(eventRevisions.eventId, id));
    expect(rev.status).toBe("pending");
  });

  it("approving a revision while a moderator edits the same event never deadlocks", async () => {
    for (let i = 0; i < 3; i++) {
      const { author, id } = await published();
      await editEvent(author, id, fx.event({ title: `Proposal ${i}` }));
      const [rev] = await db.select().from(eventRevisions).where(eq(eventRevisions.eventId, id));
      const results = await Promise.allSettled([
        approveRevision(mod, rev.id, { announcement: "none" }),
        editEvent(mod2, id, fx.event({ title: `Direct ${i}` })),
      ]);
      expect(results.every((r) => r.status === "fulfilled")).toBe(true); // no 40P01 surfaced
      const [after] = await db.select().from(eventRevisions).where(eq(eventRevisions.id, rev.id));
      expect(["approved", "rejected"]).toContain(after.status); // never left pending
    }
  });

  it("applies an approved note change through review", async () => {
    const { author, id, original } = await published();
    await editEvent(author, id, fx.event({ url: original.url, canonicalUrl: original.canonicalUrl, title: original.title, startsAt: original.startsAt, timezone: original.timezone, note: "Reviewed note" }));
    const [rev] = await db.select().from(eventRevisions).where(eq(eventRevisions.eventId, id));
    expect((await approveRevision(mod, rev.id, { announcement: "none" })).ok).toBe(true);
    expect((await statusOf(id)).note).toBe("Reviewed note");
  });

  it("saves the organizer on share, and changing it later goes through review", async () => {
    const author = await fx.user("member");
    const id = await share(author, { organizer: "Notion Philippines" });
    expect((await statusOf(id)).organizer).toBe("Notion Philippines");
    await approveTest(mod, id, { announcement: "announce_now" });
    const original = await statusOf(id);
    const same = { url: original.url, canonicalUrl: original.canonicalUrl, title: original.title, startsAt: original.startsAt, timezone: original.timezone };
    const r = await editEvent(author, id, fx.event({ ...same, organizer: "Someone Else" }));
    expect(r.ok && r.outcome).toBe("revision_created");
    expect((await statusOf(id)).organizer).toBe("Notion Philippines"); // live version unchanged until approved
    const [rev] = await db.select().from(eventRevisions).where(eq(eventRevisions.eventId, id));
    expect((await approveRevision(mod, rev.id, { announcement: "none" })).ok).toBe(true);
    expect((await statusOf(id)).organizer).toBe("Someone Else");
  });

  it("approving a revision made before the organizer existed leaves the organizer alone", async () => {
    const author = await fx.user("member");
    const id = await share(author, { organizer: "Keep Me" });
    await approveTest(mod, id, { announcement: "none" });
    const live = await statusOf(id);
    const [rev] = await db.insert(eventRevisions).values({
      eventId: id, revision: live.currentRevision + 1, authorId: author.id,
      proposedFields: { url: live.url, canonicalUrl: live.canonicalUrl, title: "Old-shape edit", startsAt: live.startsAt.toISOString(), endsAt: null, timezone: live.timezone, format: null, location: null, note: null },
    }).returning();
    expect((await approveRevision(mod, rev.id, { announcement: "none" })).ok).toBe(true);
    const after = await statusOf(id);
    expect(after.title).toBe("Old-shape edit");
    expect(after.organizer).toBe("Keep Me");
  });

  it("refuses to approve a revision whose new start time has already passed, but still allows one that keeps its start", async () => {
    const { author, id, original } = await published();
    const newStart = new Date(Date.now() + 10 * 86_400_000);
    await editEvent(author, id, fx.event({ url: original.url, canonicalUrl: original.canonicalUrl, title: "Moved", startsAt: newStart, timezone: original.timezone }));
    const [moved] = await db.select().from(eventRevisions).where(eq(eventRevisions.eventId, id));
    const later = new Date(newStart.getTime() + 3600_000);
    expect(await approveRevision(mod, moved.id, { announcement: "none", now: later })).toEqual({ ok: false, error: "event_started" });
    expect((await statusOf(id)).title).toBe(original.title); // nothing applied, revision still pending

    // Same start as the live event (a note edit): fine even after that start has passed.
    const second = await published();
    await editEvent(second.author, second.id, fx.event({ url: second.original.url, canonicalUrl: second.original.canonicalUrl, title: second.original.title, startsAt: second.original.startsAt, timezone: second.original.timezone, note: "Late note" }));
    const [kept] = await db.select().from(eventRevisions).where(eq(eventRevisions.eventId, second.id));
    const afterStart = new Date(second.original.startsAt.getTime() + 3600_000);
    expect((await approveRevision(mod, kept.id, { announcement: "none", now: afterStart })).ok).toBe(true);
  });

  it("applies an approved revision and sends an update, never a second new-event job", async () => {
    const { author, id } = await published();
    await editEvent(author, id, fx.event({ title: "Renamed event" }));
    const [rev] = await db.select().from(eventRevisions).where(eq(eventRevisions.eventId, id));
    expect(await approveRevision(mod, rev.id, { announcement: "announce_now" })).toEqual({ ok: true, jobsCreated: 1 });
    const live = await statusOf(id);
    expect(live.title).toBe("Renamed event");
    expect(live.currentRevision).toBe(rev.revision);
    const jobs = await fx.jobs(id);
    expect(jobs.filter((j) => j.type === "new_event")).toHaveLength(1);
    expect(jobs.filter((j) => j.type === "update")).toHaveLength(1);
    expect(await approveRevision(mod, rev.id, { announcement: "announce_now" })).toEqual({ ok: false, error: "wrong_status" });
  });

  it("lets a moderator reject a revision, after which a new one may be proposed", async () => {
    const { author, id } = await published();
    await editEvent(author, id, fx.event({ title: "Spammy" }));
    const [rev] = await db.select().from(eventRevisions).where(eq(eventRevisions.eventId, id));
    expect((await rejectRevision(mod, rev.id, "Not accurate")).ok).toBe(true);
    expect((await editEvent(author, id, fx.event({ title: "Honest title" }))).ok).toBe(true);
  });

  it("lets moderators and flagged members edit directly", async () => {
    const { id } = await published();
    const r = await editEvent(mod, id, fx.event({ title: "Moderator edit" }));
    expect(r.ok && r.outcome).toBe("updated");
    expect((await statusOf(id)).title).toBe("Moderator edit");
  });

  it("forbids editing someone else's event", async () => {
    const { id } = await published();
    expect(await editEvent(member, id, fx.event())).toMatchObject({ ok: false, error: "forbidden" });
  });
});

describe("cancel, unpublish, restore", () => {
  async function announced() {
    const id = await share();
    await approveTest(mod, id, { announcement: "announce_now" });
    return id;
  }

  it("skips a not-yet-posted announcement when the event is cancelled, and sends no cancellation", async () => {
    const id = await announced();
    expect((await cancelEvent(mod, id, "Venue fell through")).ok).toBe(true);
    const jobs = await fx.jobs(id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].status).toBe("skipped");
    expect((await statusOf(id)).status).toBe("cancelled");
  });

  it("queues a cancellation notice only if the original was actually posted", async () => {
    const id = await announced();
    const [job] = await fx.jobs(id);
    await markJobPosted(mod, job.id);
    const r = await cancelEvent(mod, id);
    expect(r).toEqual({ ok: true, jobsCreated: 1 });
    expect((await fx.jobs(id)).map((j) => j.type).sort()).toEqual(["cancelled", "new_event"]);
  });

  it("lets only the owner or a moderator cancel", async () => {
    const id = await announced();
    const stranger = await fx.user("member");
    expect(await cancelEvent(stranger, id)).toEqual({ ok: false, error: "forbidden" });
  });

  it("skips pending jobs on unpublish and does not re-announce on restore", async () => {
    const id = await announced();
    expect((await unpublishEvent(mod, id, "Spam report")).ok).toBe(true);
    expect((await fx.jobs(id))[0].status).toBe("skipped");
    expect((await restoreEvent(mod, id)).ok).toBe(true);
    expect((await statusOf(id)).status).toBe("published");
    expect(await fx.jobs(id)).toHaveLength(1);
  });
});

describe("audit trail", () => {
  it("records who did what", async () => {
    const id = await share();
    await approveTest(mod, id, { announcement: "none" });
    const rows = await db.select().from(auditLogs).where(eq(auditLogs.entityId, id));
    expect(rows.map((r) => r.action).sort()).toEqual(["event.approved", "event.shared"]);
    expect(rows.find((r) => r.action === "event.approved")?.actorId).toBe(mod.id);
  });
});

describe("public key is locked out (deny-all)", () => {
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  });
  const tables = ["profiles", "events", "event_revisions", "event_reviews", "announcement_destinations", "announcement_jobs", "audit_logs", "event_link_clicks", "profile_social_links", "event_attendance", "recap_posts", "recap_photos", "reports"];

  it.each(tables)("cannot read or write %s", async (t) => {
    const read = await anon.from(t).select("*").limit(1);
    expect(read.error).not.toBeNull();
    expect(read.data ?? []).toEqual([]);
    const write = await anon.from(t).insert({}).select();
    expect(write.error).not.toBeNull();
  });
});
