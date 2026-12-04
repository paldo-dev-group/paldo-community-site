"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { markJobPosted, skipJob } from "@/lib/announcements/service";
import { requireRole } from "@/lib/auth/session";
import { removeEventCover } from "@/lib/events/cover";
import {
  approveEvent, approveRevision, cancelEvent, rejectEvent, rejectRevision, requestChanges,
  restoreEvent, unpublishEvent, type AnnouncementDecision, type ModerationResult,
} from "@/lib/moderation/service";

const id = z.uuid();
const decision = z.enum(["announce_now", "digest", "none"]);

const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");

function done(result: ModerationResult, back: string, okMsg: string): never {
  revalidatePath("/moderation");
  revalidatePath("/moderation/share-queue");
  revalidatePath("/events");
  revalidatePath("/");
  const msg = result.ok ? okMsg : `error:${result.error}`;
  redirect(`${back}?msg=${encodeURIComponent(msg)}`);
}

// Every action re-checks the role itself; the proxy is never the authorization boundary.

export async function approveAction(fd: FormData) {
  const actor = await requireRole("moderator");
  const eventId = id.safeParse(str(fd, "eventId"));
  const version = z.iso.datetime().safeParse(str(fd, "version"));
  if (!eventId.success || !version.success) redirect("/moderation?msg=error:invalid");
  // Approving always announces; the moderator then posts it to WhatsApp from the dialog that follows.
  const r = await approveEvent(actor, eventId.data, {
    announcement: "announce_now",
    expectedUpdatedAt: new Date(version.data),
  });
  if (r.ok) {
    revalidatePath("/moderation"); revalidatePath("/moderation/share-queue"); revalidatePath("/events"); revalidatePath("/");
    // Nothing to show in the dialog when no destination is configured: say so instead of silently skipping it.
    if (r.jobsCreated === 0) redirect("/moderation?msg=approved_no_announcement");
    redirect(`/moderation?msg=approved&share=${eventId.data}`);
  }
  done(r, "/moderation", "approved");
}

export async function requestChangesAction(fd: FormData) {
  const actor = await requireRole("moderator");
  const eventId = id.safeParse(str(fd, "eventId"));
  if (!eventId.success) redirect("/moderation?msg=error:invalid");
  done(await requestChanges(actor, eventId.data, str(fd, "reason")), "/moderation", "changes_requested");
}

export async function rejectAction(fd: FormData) {
  const actor = await requireRole("moderator");
  const eventId = id.safeParse(str(fd, "eventId"));
  if (!eventId.success) redirect("/moderation?msg=error:invalid");
  done(await rejectEvent(actor, eventId.data, str(fd, "reason")), "/moderation", "rejected");
}

export async function approveRevisionAction(fd: FormData) {
  const actor = await requireRole("moderator");
  const revId = id.safeParse(str(fd, "revisionId"));
  const ann = decision.safeParse(str(fd, "announcement"));
  if (!revId.success || !ann.success) redirect("/moderation?msg=error:invalid");
  done(await approveRevision(actor, revId.data, { announcement: ann.data as AnnouncementDecision }), "/moderation", "revision_approved");
}

export async function rejectRevisionAction(fd: FormData) {
  const actor = await requireRole("moderator");
  const revId = id.safeParse(str(fd, "revisionId"));
  if (!revId.success) redirect("/moderation?msg=error:invalid");
  done(await rejectRevision(actor, revId.data, str(fd, "reason")), "/moderation", "revision_rejected");
}

export async function unpublishAction(fd: FormData) {
  const actor = await requireRole("moderator");
  const eventId = id.safeParse(str(fd, "eventId"));
  if (!eventId.success) redirect("/moderation?msg=error:invalid");
  done(await unpublishEvent(actor, eventId.data, str(fd, "reason")), "/moderation", "unpublished");
}

export async function restoreAction(fd: FormData) {
  const actor = await requireRole("moderator");
  const eventId = id.safeParse(str(fd, "eventId"));
  if (!eventId.success) redirect("/moderation?msg=error:invalid");
  done(await restoreEvent(actor, eventId.data), "/moderation", "restored");
}

export async function cancelEventAction(fd: FormData) {
  const actor = await requireRole("moderator");
  const eventId = id.safeParse(str(fd, "eventId"));
  if (!eventId.success) redirect("/moderation?msg=error:invalid");
  done(await cancelEvent(actor, eventId.data, str(fd, "reason")), "/moderation", "cancelled");
}

// ---- share queue

export async function markPostedAction(fd: FormData) {
  const actor = await requireRole("moderator");
  const jobId = id.safeParse(str(fd, "jobId"));
  const back = str(fd, "from") === "moderation" ? "/moderation" : "/moderation/share-queue";
  if (!jobId.success) redirect(`${back}?msg=error:invalid`);
  const r = await markJobPosted(actor, jobId.data);
  revalidatePath("/moderation/share-queue");
  redirect(`${back}?msg=${r.ok ? "posted" : `error:${r.error}`}`);
}

export async function skipJobAction(fd: FormData) {
  const actor = await requireRole("moderator");
  const jobId = id.safeParse(str(fd, "jobId"));
  if (!jobId.success) redirect("/moderation/share-queue?msg=error:invalid");
  const r = await skipJob(actor, jobId.data, str(fd, "reason") || "skipped by moderator");
  revalidatePath("/moderation/share-queue");
  redirect(`/moderation/share-queue?msg=${r.ok ? "skipped" : `error:${r.error}`}`);
}

export async function removeCoverAction(fd: FormData) {
  const actor = await requireRole("moderator");
  const eventId = id.safeParse(str(fd, "eventId"));
  if (!eventId.success) redirect("/moderation?msg=error:invalid");
  const r = await removeEventCover(actor, eventId.data);
  revalidatePath("/moderation");
  revalidatePath("/events");
  revalidatePath("/");
  revalidatePath("/events/[slug]", "page");
  redirect(`/moderation?msg=${encodeURIComponent(r.ok ? "cover_removed" : `error:${r.error}`)}`);
}
