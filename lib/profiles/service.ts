import { randomBytes } from "node:crypto";
import { and, asc, eq, max } from "drizzle-orm";
import { writeAudit } from "@/lib/audit/log";
import type { Profile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { pgConstraint, pgErrorCode } from "@/lib/db/errors";
import { profileSocialLinks, profiles } from "@/lib/db/schema";
import { AVATAR_BUCKET, processAvatar, type AvatarResult } from "@/lib/media/avatar";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ProfileEditInput } from "@/lib/validation/profile";
import { MAX_SOCIAL_LINKS, parseSocialLink } from "./social";

const active = (p: Profile) => p.accountStatus === "active";

// ------------------------------------------------------------------ details

export async function updateProfileDetails(actor: Profile, input: ProfileEditInput): Promise<{ ok: boolean }> {
  if (!active(actor)) return { ok: false };
  await db.transaction(async (tx) => {
    await tx.update(profiles).set({
      displayName: input.displayName, headline: input.headline, bio: input.bio, location: input.location,
      skills: input.skills, openTo: input.openTo, visibility: input.visibility, updatedAt: new Date(),
    }).where(eq(profiles.id, actor.id));
    await writeAudit(tx, { actorId: actor.id, action: "profile.updated", entityType: "profile", entityId: actor.id });
  });
  return { ok: true };
}

// ------------------------------------------------------------- social links

export type LinkResult =
  | { ok: true }
  | { ok: false; error: "forbidden" | "invalid" | "duplicate" | "limit" | "not_found"; message?: string };

export async function listSocialLinks(profileId: string) {
  return db.select().from(profileSocialLinks).where(eq(profileSocialLinks.profileId, profileId)).orderBy(asc(profileSocialLinks.sortOrder), asc(profileSocialLinks.createdAt));
}

/** Serializes link edits per member by locking the profile row, so the 10-link limit can't be raced. */
async function lockProfile(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], id: string) {
  await tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, id)).for("update");
}

export async function addSocialLink(actor: Profile, rawUrl: string): Promise<LinkResult> {
  if (!active(actor)) return { ok: false, error: "forbidden" };
  const parsed = parseSocialLink(rawUrl);
  if (!parsed.ok) return { ok: false, error: "invalid", message: parsed.error };

  try {
    return await db.transaction(async (tx): Promise<LinkResult> => {
      await lockProfile(tx, actor.id);
      const existing = await tx.select().from(profileSocialLinks).where(eq(profileSocialLinks.profileId, actor.id));
      if (existing.length >= MAX_SOCIAL_LINKS) return { ok: false, error: "limit" };
      if (existing.some((l) => { const p = parseSocialLink(l.url); return p.ok && p.dedupeKey === parsed.dedupeKey; })) {
        return { ok: false, error: "duplicate" };
      }
      const [{ top }] = await tx.select({ top: max(profileSocialLinks.sortOrder) }).from(profileSocialLinks).where(eq(profileSocialLinks.profileId, actor.id));
      await tx.insert(profileSocialLinks).values({
        profileId: actor.id, platform: parsed.platform, url: parsed.url, sortOrder: (top ?? -1) + 1,
      });
      return { ok: true };
    });
  } catch (e) {
    if (pgErrorCode(e) === "23505" && pgConstraint(e) === "profile_social_links_profile_url_key") return { ok: false, error: "duplicate" };
    throw e;
  }
}

export async function removeSocialLink(actor: Profile, linkId: string): Promise<LinkResult> {
  if (!active(actor)) return { ok: false, error: "forbidden" };
  const removed = await db.delete(profileSocialLinks)
    .where(and(eq(profileSocialLinks.id, linkId), eq(profileSocialLinks.profileId, actor.id)))
    .returning({ id: profileSocialLinks.id });
  return removed.length ? { ok: true } : { ok: false, error: "not_found" };
}

export async function moveSocialLink(actor: Profile, linkId: string, direction: "up" | "down"): Promise<LinkResult> {
  if (!active(actor)) return { ok: false, error: "forbidden" };
  return db.transaction(async (tx): Promise<LinkResult> => {
    await lockProfile(tx, actor.id);
    const rows = await tx.select().from(profileSocialLinks).where(eq(profileSocialLinks.profileId, actor.id))
      .orderBy(asc(profileSocialLinks.sortOrder), asc(profileSocialLinks.createdAt));
    const i = rows.findIndex((r) => r.id === linkId);
    if (i < 0) return { ok: false, error: "not_found" };
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= rows.length) return { ok: true }; // already at the edge
    const order = rows.map((r) => r.id);
    [order[i], order[j]] = [order[j], order[i]];
    // Rewrite contiguous positions so duplicates in sortOrder can never cause a no-op swap.
    for (let pos = 0; pos < order.length; pos++) {
      await tx.update(profileSocialLinks).set({ sortOrder: pos }).where(eq(profileSocialLinks.id, order[pos]));
    }
    return { ok: true };
  });
}

// ------------------------------------------------------------------- avatar

export type AvatarError = Extract<AvatarResult, { ok: false }>["error"] | "forbidden" | "storage_failed";

async function deleteAvatarFiles(path: string | null | undefined): Promise<void> {
  if (!path) return;
  const { error } = await createSupabaseAdminClient().storage.from(AVATAR_BUCKET).remove([`${path}-512.webp`, `${path}-128.webp`]);
  if (error) console.error("avatar cleanup failed", error.message); // orphan files are harmless; don't fail the request
}

/** Processes the upload in memory (raw bytes are never stored), then swaps the stored files. */
export async function setAvatar(actor: Profile, file: Buffer): Promise<{ ok: true } | { ok: false; error: AvatarError }> {
  if (!active(actor)) return { ok: false, error: "forbidden" };
  const processed = await processAvatar(file);
  if (!processed.ok) return { ok: false, error: processed.error };

  const path = `${actor.id}/${randomBytes(12).toString("hex")}`; // unguessable file name
  const bucket = createSupabaseAdminClient().storage.from(AVATAR_BUCKET);
  const opts = { contentType: "image/webp", cacheControl: "300", upsert: false };
  const [a, b] = await Promise.all([bucket.upload(`${path}-512.webp`, processed.large, opts), bucket.upload(`${path}-128.webp`, processed.small, opts)]);
  if (a.error || b.error) {
    await deleteAvatarFiles(path);
    return { ok: false, error: "storage_failed" };
  }

  try {
    const old = await db.transaction(async (tx) => {
      const [before] = await tx.select({ avatarPath: profiles.avatarPath }).from(profiles).where(eq(profiles.id, actor.id)).for("update");
      await tx.update(profiles).set({ avatarPath: path, updatedAt: new Date() }).where(eq(profiles.id, actor.id));
      await writeAudit(tx, { actorId: actor.id, action: "profile.avatar_set", entityType: "profile", entityId: actor.id });
      return before?.avatarPath ?? null;
    });
    await deleteAvatarFiles(old); // replacing deletes the old files
    return { ok: true };
  } catch (e) {
    await deleteAvatarFiles(path);
    throw e;
  }
}

export async function removeAvatar(actor: Profile): Promise<{ ok: boolean }> {
  if (!active(actor)) return { ok: false };
  const old = await db.transaction(async (tx) => {
    const [before] = await tx.select({ avatarPath: profiles.avatarPath }).from(profiles).where(eq(profiles.id, actor.id)).for("update");
    await tx.update(profiles).set({ avatarPath: null, updatedAt: new Date() }).where(eq(profiles.id, actor.id));
    await writeAudit(tx, { actorId: actor.id, action: "profile.avatar_removed", entityType: "profile", entityId: actor.id });
    return before?.avatarPath ?? null;
  });
  await deleteAvatarFiles(old);
  return { ok: true };
}

