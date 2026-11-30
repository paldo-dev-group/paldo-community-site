"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireProfile } from "@/lib/auth/session";
import { eventFormToRaw, type EventFormState } from "@/lib/events/form";
import { applyCoverInput } from "@/lib/events/cover";
import { readCoverInput } from "@/lib/events/cover-input";
import { editEvent } from "@/lib/events/service";
import { parseEventInput } from "@/lib/validation/event";

const idSchema = z.uuid();

const ERRORS = {
  not_found: "That event no longer exists.",
  forbidden: "You can't edit this event.",
  not_editable: "This event can't be edited in its current state.",
  start_in_past: "The new start time must be in the future.",
  revision_pending: "You already have a change waiting for review. Please wait for a moderator.",
  conflict: "The event changed while you were editing. Reload and try again.",
  rate_limited: "You're editing a lot. Please wait a few minutes and try again.",
} as const;

export async function editEventAction(_prev: EventFormState, fd: FormData): Promise<EventFormState> {
  const profile = await requireProfile();
  const id = idSchema.safeParse(fd.get("eventId"));
  if (!id.success) return { message: ERRORS.not_found };

  const raw = eventFormToRaw(fd);
  const parsed = parseEventInput(raw, { requireFutureStart: false });
  if (!parsed.ok) return { errors: parsed.errors, values: raw };
  const coverInput = await readCoverInput(fd);
  if (!coverInput.ok) return { errors: { cover: [coverInput.message] }, values: raw };

  const r = await editEvent(profile, id.data, parsed.data);
  if (!r.ok) return { message: ERRORS[r.error], values: raw };
  const coverNote = (await applyCoverInput(profile, id.data, coverInput)) ? "" : "&coverFailed=1";
  redirect(`/my-events?edited=${r.outcome}${coverNote}`);
}
