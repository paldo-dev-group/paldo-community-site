"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireProfile } from "@/lib/auth/session";
import { getEventSlug } from "@/lib/recaps/queries";
import { createRecapPost, deleteRecapPost, editRecapPost, removeRecapPhoto } from "@/lib/recaps/service";
import { REPORT_REASONS, createReport } from "@/lib/reports/service";

const slugSchema = z.string().regex(/^[a-z0-9-]{1,200}$/);
const id = z.uuid();
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");

function back(slug: string, msg: string): never {
  revalidatePath(`/events/${slug}`);
  redirect(`/events/${slug}?msg=${encodeURIComponent(msg)}#recaps`);
}

// Every action re-checks the signed-in member itself; the service re-checks ownership and event state.

/** Called from the composer (client). Photos are uploaded afterwards, one request each. */
export async function createRecapPostAction(input: { eventId: string; body: string }): Promise<{ ok: true; postId: string } | { ok: false; error: string }> {
  const profile = await requireProfile();
  const parsed = z.object({ eventId: id, body: z.string().max(5000) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const r = await createRecapPost(profile, parsed.data.eventId, parsed.data.body);
  if (!r.ok) return { ok: false, error: r.error };
  const slug = await getEventSlug(parsed.data.eventId);
  if (slug) revalidatePath(`/events/${slug}`);
  return { ok: true, postId: r.postId };
}

/** Lets the composer refresh the page after uploads finish. The slug is looked up, not taken from the client. */
export async function refreshEventAction(eventId: string): Promise<void> {
  await requireProfile();
  const parsed = id.safeParse(eventId);
  if (!parsed.success) return;
  const slug = await getEventSlug(parsed.data);
  if (slug) revalidatePath(`/events/${slug}`);
}

export async function editRecapPostAction(fd: FormData): Promise<void> {
  const profile = await requireProfile();
  const slug = slugSchema.safeParse(str(fd, "slug"));
  const postId = id.safeParse(str(fd, "postId"));
  if (!slug.success) redirect("/events");
  if (!postId.success) back(slug.data, "error:invalid");
  const r = await editRecapPost(profile, postId.data, str(fd, "body"));
  back(slug.data, r.ok ? "recap_saved" : `error:${r.error}`);
}

export async function deleteRecapPostAction(fd: FormData): Promise<void> {
  const profile = await requireProfile();
  const slug = slugSchema.safeParse(str(fd, "slug"));
  const postId = id.safeParse(str(fd, "postId"));
  if (!slug.success) redirect("/events");
  if (!postId.success) back(slug.data, "error:invalid");
  const r = await deleteRecapPost(profile, postId.data);
  back(slug.data, r.ok ? "recap_deleted" : `error:${r.error}`);
}

export async function deleteRecapPhotoAction(fd: FormData): Promise<void> {
  const profile = await requireProfile();
  const slug = slugSchema.safeParse(str(fd, "slug"));
  const photoId = id.safeParse(str(fd, "photoId"));
  if (!slug.success) redirect("/events");
  if (!photoId.success) back(slug.data, "error:invalid");
  const r = await removeRecapPhoto(profile, photoId.data);
  back(slug.data, r.ok ? "recap_photo_deleted" : `error:${r.error}`);
}

export async function reportAction(fd: FormData): Promise<void> {
  const profile = await requireProfile();
  const slug = slugSchema.safeParse(str(fd, "slug"));
  if (!slug.success) redirect("/events");
  const parsed = z.object({
    entityType: z.enum(["recap_post", "recap_photo"]), entityId: id, reason: z.enum(REPORT_REASONS), details: z.string().max(2000).optional(),
  }).safeParse({ entityType: str(fd, "entityType"), entityId: str(fd, "entityId"), reason: str(fd, "reason"), details: str(fd, "details") });
  if (!parsed.success) back(slug.data, "error:invalid");
  const r = await createReport(profile, parsed.data);
  back(slug.data, r.ok ? "reported" : `error:${r.error === "limit" ? "report_limit" : r.error}`);
}
