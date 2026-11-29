"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth/session";
import { withdrawEvent } from "@/lib/events/service";
import { cancelEvent } from "@/lib/moderation/service";

const idSchema = z.uuid();

export async function withdrawAction(fd: FormData): Promise<void> {
  const profile = await requireProfile();
  const id = idSchema.safeParse(fd.get("eventId"));
  if (!id.success) return;
  await withdrawEvent(profile, id.data);
  revalidatePath("/my-events");
}

export async function cancelAction(fd: FormData): Promise<void> {
  const profile = await requireProfile();
  const id = idSchema.safeParse(fd.get("eventId"));
  if (!id.success) return;
  const reason = fd.get("reason");
  await cancelEvent(profile, id.data, typeof reason === "string" ? reason : undefined);
  revalidatePath("/my-events");
  revalidatePath("/events");
}
