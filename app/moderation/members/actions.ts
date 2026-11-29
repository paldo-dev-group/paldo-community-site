"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { runCleanupTasks } from "@/lib/accounts/cleanup";
import { reinstateAccount, suspendAccount } from "@/lib/accounts/service";
import { requireRole } from "@/lib/auth/session";

const id = z.uuid();
const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

// Admin is re-checked here (never trust the proxy) and again, against the database, inside the service.
function finish(r: { ok: true } | { ok: false; error: string }, okMsg: string): never {
  revalidatePath("/moderation/members");
  revalidatePath("/events/[slug]", "page");
  redirect(`/moderation/members?msg=${encodeURIComponent(r.ok ? okMsg : `error:${r.error}`)}`);
}

export async function suspendMemberAction(fd: FormData): Promise<void> {
  const actor = await requireRole("admin");
  const memberId = id.safeParse(text(fd.get("memberId")));
  if (!memberId.success) redirect("/moderation/members?msg=error:not_found");
  finish(await suspendAccount(actor, memberId.data, text(fd.get("reason"))), "member_suspended");
}

export async function reinstateMemberAction(fd: FormData): Promise<void> {
  const actor = await requireRole("admin");
  const memberId = id.safeParse(text(fd.get("memberId")));
  if (!memberId.success) redirect("/moderation/members?msg=error:not_found");
  finish(await reinstateAccount(actor, memberId.data), "member_reinstated");
}

export async function runCleanupAction(): Promise<void> {
  await requireRole("admin");
  const r = await runCleanupTasks();
  redirect(`/moderation/members?msg=${r.failed > 0 ? "error:cleanup_failed" : "cleanup_done"}`);
}
