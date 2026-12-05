"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { setAttendance } from "@/lib/attendance/service";
import { requireProfile } from "@/lib/auth/session";

const schema = z.object({
  eventId: z.uuid(),
  slug: z.string().regex(/^[a-z0-9-]{1,200}$/),
  answer: z.enum(["going", "not_going", "clear"]),
});

export async function setAttendanceAction(fd: FormData): Promise<void> {
  const profile = await requireProfile(); // guests are sent to sign in; the service re-checks the account
  const parsed = schema.safeParse({ eventId: fd.get("eventId"), slug: fd.get("slug"), answer: fd.get("answer") });
  if (!parsed.success) redirect("/events");
  const { eventId, slug, answer } = parsed.data;
  const r = await setAttendance(profile, eventId, answer === "clear" ? null : answer);
  revalidatePath(`/events/${slug}`);
  revalidatePath("/my-events");
  revalidatePath("/events");
  revalidatePath("/");
  if (!r.ok) redirect(`/events/${slug}?msg=error:${r.error === "not_found" ? "not_found" : r.error === "rate_limited" ? "rate_limited" : "not_open"}`, RedirectType.replace);
}
