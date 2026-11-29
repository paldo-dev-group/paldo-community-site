"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { resolveReport } from "@/lib/reports/service";

const id = z.uuid();

// The role is re-checked here and again inside resolveReport; the proxy is never the authorization boundary.
async function resolve(fd: FormData, action: "hide" | "dismiss") {
  const actor = await requireRole("moderator");
  const reportId = id.safeParse(typeof fd.get("reportId") === "string" ? fd.get("reportId") : "");
  if (!reportId.success) redirect("/moderation/reports?msg=error:invalid");
  const r = await resolveReport(actor, reportId.data, action);
  revalidatePath("/moderation/reports");
  revalidatePath("/events/[slug]", "page");
  const msg = r.ok ? (action === "hide" ? "report_hidden" : "report_dismissed") : `error:${r.error}`;
  redirect(`/moderation/reports?msg=${encodeURIComponent(msg)}`);
}

export async function hideReportedAction(fd: FormData): Promise<void> {
  await resolve(fd, "hide");
}

export async function dismissReportAction(fd: FormData): Promise<void> {
  await resolve(fd, "dismiss");
}
