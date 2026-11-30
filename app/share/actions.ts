"use server";

import { redirect } from "next/navigation";
import { hasRole } from "@/lib/auth/roles";
import { requireProfile } from "@/lib/auth/session";
import { eventFormToRaw, type EventFormState } from "@/lib/events/form";
import type { LinkPreview } from "@/lib/events/preview";
import { previewLinkForMember } from "@/lib/events/preview/member";
import { shareEvent } from "@/lib/events/service";
import { publishEventDirectly } from "@/lib/moderation/service";
import { parseEventInput } from "@/lib/validation/event";

const MESSAGES = {
  forbidden: "Your account can't share events right now.",
  pending_limit: "You already have 3 events waiting for review. Please wait for a moderator to review them.",
  daily_limit: "You've reached today's sharing limit. Try again tomorrow.",
  rate_limited: "You're sharing a lot. Please wait a while and try again.",
} as const;

export async function shareEventAction(_prev: EventFormState, fd: FormData): Promise<EventFormState> {
  const profile = await requireProfile(); // authorization happens here, not in the proxy
  const raw = eventFormToRaw(fd);
  const parsed = parseEventInput(raw);
  if (!parsed.ok) return { errors: parsed.errors, values: raw };

  if (hasRole(profile, "moderator") || profile.canPublishDirectly) {
    const r = await publishEventDirectly(profile, parsed.data, {
      announcement: parsed.data.announceRequested ? "announce_now" : "none",
    });
    if (!r.ok) return { message: MESSAGES.forbidden, values: raw };
    redirect(`/events/${r.slug}`);
  }

  const r = await shareEvent(profile, parsed.data);
  if (!r.ok) return { message: MESSAGES[r.error], values: raw };
  const dup = r.duplicates.length > 0 ? "&duplicate=1" : "";
  redirect(`/my-events?shared=1${dup}`);
}

/** "Fill from link": reads title and date hints from the pasted page. Fetches only on this explicit request. */
export async function previewEventLinkAction(
  url: string,
  timezone: string,
): Promise<{ ok: true; preview: LinkPreview } | { ok: false; message: string }> {
  const profile = await requireProfile(); // authorization happens here, not in the proxy
  if (typeof url !== "string" || typeof timezone !== "string") return { ok: false, message: "That link isn't valid. It should start with https://" };
  return previewLinkForMember(profile.id, url.slice(0, 2100), timezone.slice(0, 64));
}
