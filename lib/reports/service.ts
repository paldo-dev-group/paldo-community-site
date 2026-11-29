import { checkRateLimit } from "@/lib/rate-limit";
import { and, count, eq, inArray, ne } from "drizzle-orm";
import { writeAudit } from "@/lib/audit/log";
import { hasRole } from "@/lib/auth/roles";
import type { Profile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { events, profiles, recapPhotos, recapPosts, reports } from "@/lib/db/schema";
import { cleanText } from "@/lib/validation/event";

export const REPORT_REASONS = ["spam", "inappropriate", "i_am_in_this_photo", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  spam: "Spam", inappropriate: "Inappropriate", i_am_in_this_photo: "I'm in this photo and want it removed", other: "Something else",
};
export type ReportTarget = "recap_post" | "recap_photo";
export const MAX_OPEN_REPORTS_PER_MEMBER = 20;

export type ReportError = "forbidden" | "not_found" | "invalid" | "limit" | "wrong_status" | "rate_limited";
export type ReportResult = { ok: true } | { ok: false; error: ReportError };

/** Members flag a recap post or photo. A repeat report on the same item is accepted silently (one open report each). */
export async function createReport(
  actor: Profile,
  input: { entityType: ReportTarget; entityId: string; reason: ReportReason; details?: string | null },
): Promise<ReportResult> {
  if (actor.accountStatus !== "active") return { ok: false, error: "forbidden" };
  if (!REPORT_REASONS.includes(input.reason)) return { ok: false, error: "invalid" };
  const details = cleanText(input.details ?? "", true);
  if (details.length > 500) return { ok: false, error: "invalid" };
  if (!(await checkRateLimit(actor.id, "report")).ok) return { ok: false, error: "rate_limited" };

  return db.transaction(async (tx): Promise<ReportResult> => {
    // The reporter's own row serialises their reports, so the open-report cap can't be raced.
    const [me] = await tx.select({ s: profiles.accountStatus }).from(profiles).where(eq(profiles.id, actor.id)).for("update");
    if (me?.s !== "active") return { ok: false, error: "forbidden" };

    const visible = input.entityType === "recap_post"
      ? await tx.select({ id: recapPosts.id }).from(recapPosts)
          .innerJoin(events, eq(recapPosts.eventId, events.id))
          .where(and(eq(recapPosts.id, input.entityId), eq(recapPosts.status, "visible"), eq(events.status, "published")))
      : await tx.select({ id: recapPhotos.id }).from(recapPhotos)
          .innerJoin(recapPosts, eq(recapPhotos.postId, recapPosts.id))
          .innerJoin(events, eq(recapPosts.eventId, events.id))
          .where(and(eq(recapPhotos.id, input.entityId), eq(recapPhotos.status, "visible"), eq(recapPosts.status, "visible"), eq(events.status, "published")));
    if (visible.length === 0) return { ok: false, error: "not_found" };

    const [dupe] = await tx.select({ id: reports.id }).from(reports).where(and(
      eq(reports.reporterId, actor.id), eq(reports.entityType, input.entityType), eq(reports.entityId, input.entityId), eq(reports.status, "open"),
    ));
    if (dupe) return { ok: true };
    const [{ n }] = await tx.select({ n: count() }).from(reports).where(and(eq(reports.reporterId, actor.id), eq(reports.status, "open")));
    if (n >= MAX_OPEN_REPORTS_PER_MEMBER) return { ok: false, error: "limit" };

    const [r] = await tx.insert(reports).values({
      reporterId: actor.id, entityType: input.entityType, entityId: input.entityId, reason: input.reason, details: details || null,
    }).returning({ id: reports.id });
    await writeAudit(tx, { actorId: actor.id, action: "report.created", entityType: "report", entityId: r.id, metadata: { target: input.entityType, reason: input.reason } });
    return { ok: true };
  });
}

export type ReportRow = {
  id: string; entityType: string; entityId: string; reason: ReportReason; details: string | null; createdAt: Date;
  reporter: { username: string; displayName: string };
  target: null | {
    kind: "recap_post" | "recap_photo"; status: string; eventSlug: string; eventTitle: string;
    authorName: string; authorUsername: string; bodyMd: string | null; photoId?: string; altText?: string | null; postPhotoIds?: string[];
  };
};

/** Moderator view of the open queue, oldest first, with the reported item in context. */
export async function listOpenReports(actor: Pick<Profile, "role">, limit = 50): Promise<ReportRow[]> {
  if (!hasRole(actor, "moderator")) return [];
  const rows = await db
    .select({
      id: reports.id, entityType: reports.entityType, entityId: reports.entityId, reason: reports.reason, details: reports.details,
      createdAt: reports.createdAt, username: profiles.username, displayName: profiles.displayName,
    })
    .from(reports).innerJoin(profiles, eq(reports.reporterId, profiles.id))
    .where(eq(reports.status, "open")).orderBy(reports.createdAt).limit(limit);

  const postIds = rows.filter((r) => r.entityType === "recap_post").map((r) => r.entityId);
  const photoIds = rows.filter((r) => r.entityType === "recap_photo").map((r) => r.entityId);
  const photos = photoIds.length
    ? await db.select({ id: recapPhotos.id, postId: recapPhotos.postId, status: recapPhotos.status, altText: recapPhotos.altText }).from(recapPhotos).where(inArray(recapPhotos.id, photoIds))
    : [];
  const allPostIds = [...new Set([...postIds, ...photos.map((p) => p.postId)])];
  const posts = allPostIds.length
    ? await db.select({
        id: recapPosts.id, status: recapPosts.status, bodyMd: recapPosts.bodyMd, slug: events.slug, title: events.title,
        authorName: profiles.displayName, authorUsername: profiles.username,
      }).from(recapPosts).innerJoin(events, eq(recapPosts.eventId, events.id)).innerJoin(profiles, eq(recapPosts.authorId, profiles.id))
        .where(inArray(recapPosts.id, allPostIds))
    : [];
  const postPhotos = postIds.length
    ? await db.select({ id: recapPhotos.id, postId: recapPhotos.postId }).from(recapPhotos)
        .where(and(inArray(recapPhotos.postId, postIds), eq(recapPhotos.status, "visible")))
    : [];

  return rows.map((r) => {
    let target: ReportRow["target"] = null;
    if (r.entityType === "recap_post") {
      const p = posts.find((x) => x.id === r.entityId);
      if (p) target = { kind: "recap_post", status: p.status, eventSlug: p.slug, eventTitle: p.title, authorName: p.authorName, authorUsername: p.authorUsername, bodyMd: p.bodyMd, postPhotoIds: postPhotos.filter((x) => x.postId === p.id).map((x) => x.id).slice(0, 6) };
    } else if (r.entityType === "recap_photo") {
      const ph = photos.find((x) => x.id === r.entityId);
      const p = ph && posts.find((x) => x.id === ph.postId);
      if (ph && p) target = { kind: "recap_photo", status: ph.status, eventSlug: p.slug, eventTitle: p.title, authorName: p.authorName, authorUsername: p.authorUsername, bodyMd: p.bodyMd, photoId: ph.id, altText: ph.altText };
    }
    return {
      id: r.id, entityType: r.entityType, entityId: r.entityId, reason: r.reason, details: r.details, createdAt: r.createdAt,
      reporter: { username: r.username, displayName: r.displayName }, target,
    };
  });
}

/**
 * Moderator decision. "hide" hides the reported item and closes every open report on it;
 * "dismiss" closes just this report. Both are audited. Hidden items disappear from every view.
 */
export async function resolveReport(actor: Profile, reportId: string, action: "hide" | "dismiss"): Promise<ReportResult> {
  if (actor.accountStatus !== "active" || !hasRole(actor, "moderator")) return { ok: false, error: "forbidden" };
  return db.transaction(async (tx): Promise<ReportResult> => {
    const [report] = await tx.select().from(reports).where(eq(reports.id, reportId)).for("update");
    if (!report) return { ok: false, error: "not_found" };
    if (report.status !== "open") return { ok: false, error: "wrong_status" };
    const now = new Date();

    if (action === "dismiss") {
      await tx.update(reports).set({ status: "dismissed", handledBy: actor.id, handledAt: now }).where(eq(reports.id, reportId));
      await writeAudit(tx, { actorId: actor.id, action: "report.dismissed", entityType: "report", entityId: reportId });
      return { ok: true };
    }

    let changed: { id: string }[];
    if (report.entityType === "recap_post") {
      changed = await tx.update(recapPosts).set({ status: "hidden", updatedAt: now })
        .where(and(eq(recapPosts.id, report.entityId), ne(recapPosts.status, "deleted"))).returning({ id: recapPosts.id });
      if (changed.length > 0) await writeAudit(tx, { actorId: actor.id, action: "recap.post_hidden", entityType: "recap_post", entityId: report.entityId, metadata: { reportId } });
    } else if (report.entityType === "recap_photo") {
      changed = await tx.update(recapPhotos).set({ status: "hidden" })
        .where(and(eq(recapPhotos.id, report.entityId), ne(recapPhotos.status, "deleted"))).returning({ id: recapPhotos.id });
      if (changed.length > 0) await writeAudit(tx, { actorId: actor.id, action: "recap.photo_hidden", entityType: "recap_photo", entityId: report.entityId, metadata: { reportId } });
    } else {
      return { ok: false, error: "invalid" };
    }

    if (changed.length === 0) {
      // The author already deleted it, so there is nothing to hide. Close the report and say so in the audit log,
      // instead of recording a hide that never happened.
      await tx.update(reports).set({ status: "dismissed", handledBy: actor.id, handledAt: now })
        .where(and(eq(reports.entityType, report.entityType), eq(reports.entityId, report.entityId), eq(reports.status, "open")));
      await writeAudit(tx, { actorId: actor.id, action: "report.closed_target_gone", entityType: "report", entityId: reportId });
      return { ok: true };
    }
    await tx.update(reports).set({ status: "actioned", handledBy: actor.id, handledAt: now })
      .where(and(eq(reports.entityType, report.entityType), eq(reports.entityId, report.entityId), eq(reports.status, "open")));
    return { ok: true };
  });
}

export async function openReportCount(): Promise<number> {
  const [r] = await db.select({ n: count() }).from(reports).where(eq(reports.status, "open"));
  return r?.n ?? 0;
}
