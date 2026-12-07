import { createClient } from "@supabase/supabase-js";
import { eq, inArray, like, or } from "drizzle-orm";
import type { Profile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { announcementDestinations, announcementJobs, auditLogs, cleanupTasks, events, profiles, reports } from "@/lib/db/schema";
import { parseEventUrl } from "@/lib/events/url";
import type { ParsedEvent } from "@/lib/validation/event";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const rand = () => Math.random().toString(36).slice(2, 10);

/** Approves what the moderator currently sees (reads the version first), like the review page does. */
export async function approveTest(
  actor: Profile,
  eventId: string,
  opts: { announcement: "announce_now" | "digest" | "none"; now?: Date },
) {
  const { approveEvent } = await import("@/lib/moderation/service");
  const [e] = await db.select({ u: events.updatedAt }).from(events).where(eq(events.id, eventId));
  return approveEvent(actor, eventId, { ...opts, expectedUpdatedAt: e?.u ?? new Date(0) });
}

export class Fixture {
  userIds: string[] = [];
  eventIds: string[] = [];
  destinationId?: string;

  async destination() {
    const [d] = await db.insert(announcementDestinations).values({
      label: "IT destination", provider: "manual", environment: process.env.APP_ENV!, enabled: true,
    }).returning({ id: announcementDestinations.id });
    this.destinationId = d.id;
    return d.id;
  }

  async user(role: Profile["role"] = "member", extra: Partial<typeof profiles.$inferInsert> = {}): Promise<Profile> {
    const tag = rand();
    const { data, error } = await admin.auth.admin.createUser({ email: `it-${tag}@paldo.test`, email_confirm: true });
    if (error || !data.user) throw error ?? new Error("createUser failed");
    this.userIds.push(data.user.id);
    const [p] = await db.insert(profiles).values({
      id: data.user.id, username: `it-${tag}`, displayName: `IT ${tag}`, role, ...extra,
    }).returning();
    return p;
  }

  event(overrides: Partial<ParsedEvent> = {}): ParsedEvent {
    const u = parseEventUrl(`https://example.com/e/${rand()}`);
    if (!u.ok) throw new Error("bad url");
    return {
      url: u.url, canonicalUrl: u.canonicalUrl, title: `IT Event ${rand()}`,
      startsAt: new Date(Date.now() + 7 * 86_400_000), endsAt: null, timezone: "Asia/Manila",
      format: null, location: null, organizer: null, note: null, showAttribution: true, announceRequested: true,
      ...overrides,
    };
  }

  track(eventId: string) { this.eventIds.push(eventId); return eventId; }

  async jobs(eventId: string) {
    return db.select().from(announcementJobs).where(eq(announcementJobs.eventId, eventId));
  }

  /** Recap photos live in Storage, not the database: remove whatever the tests uploaded for these events. */
  private async removeRecapFiles(eventIds: string[]) {
    const bucket = admin.storage.from("recaps");
    for (const id of eventIds) {
      const { data: files } = await bucket.list(id, { limit: 1000 });
      if (files?.length) await bucket.remove(files.map((f) => `${id}/${f.name}`));
    }
  }

  /** Cover files live in Storage too: remove what the tests uploaded, and any cleanup tasks that point at them. */
  private async removeCoverFiles(eventIds: string[]) {
    const bucket = admin.storage.from("event-covers");
    for (const id of eventIds) {
      const { data: files } = await bucket.list(id, { limit: 1000 });
      if (files?.length) await bucket.remove(files.map((f) => `${id}/${f.name}`));
      await db.delete(cleanupTasks).where(like(cleanupTasks.path, `${id}/%`));
    }
  }

  async cleanup() {
    if (this.userIds.length) {
      const own = await db.select({ id: events.id }).from(events).where(inArray(events.creatorId, this.userIds));
      await this.removeRecapFiles([...new Set([...this.eventIds, ...own.map((o) => o.id)])]);
      await this.removeCoverFiles([...new Set([...this.eventIds, ...own.map((o) => o.id)])]);
      await db.delete(reports).where(inArray(reports.handledBy, this.userIds)); // handled_by has no cascade
    } else {
      await this.removeRecapFiles(this.eventIds);
      await this.removeCoverFiles(this.eventIds);
    }
    if (this.eventIds.length) {
      await db.delete(auditLogs).where(or(inArray(auditLogs.entityId, this.eventIds)));
      await db.delete(events).where(inArray(events.id, this.eventIds)); // cascades jobs, reviews, revisions
    }
    // Events created directly by users (not tracked) must go before their creators.
    // Avatar files live in Storage, not the database: remove anything the tests uploaded.
    for (const id of this.userIds) {
      const bucket = admin.storage.from("avatars");
      const { data: files } = await bucket.list(id);
      if (files?.length) await bucket.remove(files.map((f) => `${id}/${f.name}`));
    }
    if (this.userIds.length) {
      const stray = await db.select({ id: events.id }).from(events).where(inArray(events.creatorId, this.userIds));
      if (stray.length) {
        const ids = stray.map((s) => s.id);
        await db.delete(auditLogs).where(inArray(auditLogs.entityId, ids));
        await db.delete(events).where(inArray(events.id, ids));
      }
      await db.delete(auditLogs).where(inArray(auditLogs.actorId, this.userIds));
      await db.delete(profiles).where(inArray(profiles.id, this.userIds));
      for (const id of this.userIds) await admin.auth.admin.deleteUser(id);
    }
    if (this.destinationId) await db.delete(announcementDestinations).where(eq(announcementDestinations.id, this.destinationId));
  }
}
