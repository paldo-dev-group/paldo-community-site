import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  eventAttendance, eventRevisions, events, profileSocialLinks, profiles, recapPhotos, recapPosts, reports,
} from "@/lib/db/schema";
import { shareLockKey } from "@/lib/accounts/lock";
import { writeAudit } from "@/lib/audit/log";
import type { Profile } from "@/lib/auth/session";
import { ConflictError, transitionEvent } from "@/lib/events/service";
import { AVATAR_BUCKET } from "@/lib/media/avatar";
import { RECAP_BUCKET } from "@/lib/media/recap";
import { enqueueCleanup, runCleanupTasks } from "./cleanup";
import { cleanText } from "@/lib/validation/event";

export type AccountError =
  | "forbidden" | "not_found" | "wrong_status" | "reason_required" | "self" | "last_admin" | "conflict";
export type AccountResult = { ok: true } | { ok: false; error: AccountError };

const MAX_REASON = 200;

/** Name and username a deleted member keeps in the places that still point at them (events, audit log). */
export const DELETED_DISPLAY_NAME = "Deleted member";
export const deletedUsername = (id: string) => `deleted-${id.replace(/-/g, "").slice(0, 12)}`;

// ------------------------------------------------------------- admin: suspend / reinstate

type TargetChange = { from: "active" | "suspended"; to: "active" | "suspended"; action: string };

/**
 * Locks the acting admin and the target together, in id order so two admins acting on each other can't
 * deadlock, and re-checks the admin's role against the database (the object passed in may be stale).
 */
async function changeAccountStatus(actor: Profile, targetId: string, change: TargetChange, reason: string | null): Promise<AccountResult> {
  if (targetId === actor.id) return { ok: false, error: "self" };
  try {
    return await db.transaction(async (tx): Promise<AccountResult> => {
      const rows = await tx
        .select({ id: profiles.id, role: profiles.role, status: profiles.accountStatus })
        .from(profiles)
        .where(inArray(profiles.id, [actor.id, targetId]))
        .orderBy(profiles.id)
        .for("update");
      const me = rows.find((r) => r.id === actor.id);
      const target = rows.find((r) => r.id === targetId);
      if (!me || me.status !== "active" || me.role !== "admin") return { ok: false, error: "forbidden" };
      if (!target) return { ok: false, error: "not_found" };
      if (target.role === "admin") return { ok: false, error: "forbidden" }; // admins are never suspended by another admin through the app
      if (target.status !== change.from) return { ok: false, error: "wrong_status" };
      await tx.update(profiles).set({ accountStatus: change.to, updatedAt: new Date() }).where(eq(profiles.id, targetId));
      await writeAudit(tx, {
        actorId: actor.id, action: change.action, entityType: "profile", entityId: targetId,
        metadata: reason ? { reason } : {},
      });
      return { ok: true };
    });
  } catch (e) {
    if (e instanceof ConflictError) return { ok: false, error: "conflict" };
    throw e;
  }
}

/**
 * Suspended members can't sign in to any action (every entry point rejects non-active accounts), their name is
 * hidden from the events they shared, and their already-published events stay visible (owner decision).
 */
export async function suspendAccount(actor: Profile, targetId: string, reason: string): Promise<AccountResult> {
  const text = cleanText(reason);
  if (text.length < 3 || text.length > MAX_REASON) return { ok: false, error: "reason_required" };
  return changeAccountStatus(actor, targetId, { from: "active", to: "suspended", action: "account.suspended" }, text);
}

export function reinstateAccount(actor: Profile, targetId: string): Promise<AccountResult> {
  return changeAccountStatus(actor, targetId, { from: "suspended", to: "active", action: "account.reinstated" }, null);
}

// ------------------------------------------------------------------- self-service deletion

/**
 * Deletes the signed-in member's account (privacy notice: profile, photo, links, attendance and recaps are
 * removed; events they shared stay, without their name).
 *
 * The profiles row is kept as an anonymous placeholder because events and the audit log point at it; everything
 * personal on it is cleared. Files and the sign-in account are removed after the database change commits.
 */
export async function deleteOwnAccount(actor: Profile): Promise<AccountResult> {
  try {
    const result = await db.transaction(async (tx): Promise<AccountResult> => {
      // Wait for any share this member has in flight (it takes the same lock), so no event can appear after we read their list.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${shareLockKey(actor.id)}))`);
      // Same lock order as the rest of the app: events first, then profile rows.
      const mine = await tx.select({ id: events.id, status: events.status }).from(events)
        .where(eq(events.creatorId, actor.id)).orderBy(events.id).for("update");

      // Lock every active admin when an admin deletes themselves, so two admins can't both remove "the other one".
      const locked = await tx
        .select({ id: profiles.id, role: profiles.role, status: profiles.accountStatus, avatarPath: profiles.avatarPath })
        .from(profiles)
        .where(actor.role === "admin"
          ? or(eq(profiles.id, actor.id), and(eq(profiles.role, "admin"), eq(profiles.accountStatus, "active")))
          : eq(profiles.id, actor.id))
        .orderBy(profiles.id)
        .for("update");
      const me = locked.find((r) => r.id === actor.id);
      if (!me || me.status === "deleted") return { ok: false, error: "forbidden" }; // active or suspended members may leave
      if (me.role === "admin" && !locked.some((r) => r.id !== actor.id && r.role === "admin" && r.status === "active")) {
        return { ok: false, error: "last_admin" };
      }
      const avatarPath = me.avatarPath;

      // Recap photos: remember the files, then remove the rows (photos go with their posts).
      const myPosts = await tx.select({ id: recapPosts.id }).from(recapPosts).where(eq(recapPosts.authorId, actor.id));
      const postIds = myPosts.map((p) => p.id);
      const photos = postIds.length
        ? await tx.select({ id: recapPhotos.id, storagePath: recapPhotos.storagePath, thumbPath: recapPhotos.thumbPath })
            .from(recapPhotos).where(inArray(recapPhotos.postId, postIds))
        : [];
      const recapPaths = photos.flatMap((p) => [p.storagePath, p.thumbPath]);

      // Reports they filed, and reports about what they posted (the content is going away).
      const aboutMine = [
        ...(postIds.length ? [and(eq(reports.entityType, "recap_post"), inArray(reports.entityId, postIds))] : []),
        ...(photos.length ? [and(eq(reports.entityType, "recap_photo"), inArray(reports.entityId, photos.map((p) => p.id)))] : []),
      ];
      await tx.delete(reports).where(or(eq(reports.reporterId, actor.id), ...aboutMine));
      if (postIds.length) await tx.delete(recapPosts).where(inArray(recapPosts.id, postIds)); // photos cascade
      await tx.delete(eventAttendance).where(eq(eventAttendance.profileId, actor.id));
      await tx.delete(profileSocialLinks).where(eq(profileSocialLinks.profileId, actor.id));

      // Events they shared: anything still waiting for a moderator is withdrawn; published events stay, unattributed.
      for (const e of mine) {
        if (e.status === "changes_requested") {
          await transitionEvent(tx, e, "pending_review", { actorId: actor.id, action: "event.resubmitted_account_deleted" });
          await transitionEvent(tx, { id: e.id, status: "pending_review" }, "withdrawn", { actorId: actor.id, action: "event.withdrawn_account_deleted" });
        } else if (e.status === "pending_review") {
          await transitionEvent(tx, e, "withdrawn", { actorId: actor.id, action: "event.withdrawn_account_deleted" });
        }
      }
      await tx.update(events).set({ showAttribution: false }).where(eq(events.creatorId, actor.id));
      await tx.update(eventRevisions).set({ status: "rejected", reason: "The author deleted their account.", reviewedAt: new Date() })
        .where(and(eq(eventRevisions.authorId, actor.id), eq(eventRevisions.status, "pending")));

      // Anonymise the profile row (it stays because events and the audit log reference it).
      await tx.update(profiles).set({
        username: deletedUsername(actor.id),
        displayName: DELETED_DISPLAY_NAME,
        headline: null, bio: null, location: null,
        skills: sql`'{}'::text[]`, openTo: sql`'{}'::text[]`,
        avatarPath: null, oauthAvatarUrl: null,
        visibility: "members", role: "member", canPublishDirectly: false,
        accountStatus: "deleted", updatedAt: new Date(),
      }).where(eq(profiles.id, actor.id));
      await writeAudit(tx, { actorId: actor.id, action: "account.deleted", entityType: "profile", entityId: actor.id });
      // What must be removed after this commit is recorded in the same transaction, so a crash can't lose it.
      await enqueueCleanup(tx, [
        ...recapPaths.map((path) => ({ kind: "storage" as const, bucket: RECAP_BUCKET, path })),
        ...(avatarPath ? [`${avatarPath}-512.webp`, `${avatarPath}-128.webp`].map((path) => ({ kind: "storage" as const, bucket: AVATAR_BUCKET, path })) : []),
        { kind: "auth_user" as const, userId: actor.id },
      ]);
      return { ok: true };
    });
    if (!result.ok) return result;
  } catch (e) {
    if (e instanceof ConflictError) return { ok: false, error: "conflict" };
    throw e;
  }

  // After the commit: run the queued removals now. Anything that fails stays queued and is retried from the
  // admin members page, so the member's data is already gone either way and nothing is lost to a crash here.
  try {
    await runCleanupTasks();
  } catch (e) {
    console.error("cleanup run failed", e instanceof Error ? e.message : "unknown");
  }
  return { ok: true };
}
