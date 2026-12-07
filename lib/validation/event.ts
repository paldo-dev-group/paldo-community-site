import { z } from "zod";
import { isValidTimeZone, zonedLocalToUtc } from "@/lib/events/time";
import { parseEventUrl } from "@/lib/events/url";

export const EVENT_FORMATS = ["online", "in_person", "hybrid"] as const;
export type EventFormat = (typeof EVENT_FORMATS)[number];
export const DEFAULT_TIMEZONE = "Asia/Manila";

// Control characters, soft hyphen, and invisible or direction-changing characters (zero-width, bidi marks, embeddings, overrides, isolates).
const UNSAFE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

export function cleanText(value: string, multiline = false): string {
  const t = value.replace(UNSAFE, "");
  return (multiline ? t.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n") : t.replace(/\s+/g, " ")).trim();
}

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const rawSchema = z.object({
  url: z.string(),
  title: z.string(),
  startsAt: z.string(), // "YYYY-MM-DDTHH:mm" in `timezone`
  endsAt: z.preprocess(blankToUndefined, z.string().optional()),
  timezone: z.preprocess(blankToUndefined, z.string().optional()),
  format: z.preprocess(blankToUndefined, z.enum(EVENT_FORMATS).optional()),
  location: z.preprocess(blankToUndefined, z.string().optional()),
  organizer: z.preprocess(blankToUndefined, z.string().optional()),
  note: z.preprocess(blankToUndefined, z.string().optional()),
  showAttribution: z.boolean().default(true),
  announceRequested: z.boolean().default(true),
});

export type ParsedEvent = {
  url: string;
  canonicalUrl: string;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  timezone: string;
  format: EventFormat | null;
  location: string | null;
  organizer: string | null;
  note: string | null;
  showAttribution: boolean;
  announceRequested: boolean;
};

export type FieldErrors = Partial<Record<keyof ParsedEvent | "form", string[]>>;
export type ParseEventResult = { ok: true; data: ParsedEvent } | { ok: false; errors: FieldErrors };

/**
 * Validates the share/edit form. The start time is only required to be in the
 * future when `requireFutureStart` is true (new shares); edits to past events keep their date.
 */
export function parseEventInput(
  raw: unknown,
  opts: { now?: Date; requireFutureStart?: boolean } = {},
): ParseEventResult {
  const { now = new Date(), requireFutureStart = true } = opts;
  const shape = rawSchema.safeParse(raw);
  if (!shape.success) return { ok: false, errors: { form: ["Please check the form and try again."] } };
  const v = shape.data;
  const errors: FieldErrors = {};
  const add = (k: keyof FieldErrors, msg: string) => (errors[k] = [...(errors[k] ?? []), msg]);

  const link = parseEventUrl(v.url);
  if (!link.ok) add("url", link.error);

  const title = cleanText(v.title);
  if (title.length < 1) add("title", "Enter a title.");
  else if (title.length > 120) add("title", "Max 120 characters.");

  const timezone = v.timezone ?? DEFAULT_TIMEZONE;
  if (!isValidTimeZone(timezone)) add("timezone", "Unknown timezone.");

  const startsAt = zonedLocalToUtc(v.startsAt, timezone);
  if (!startsAt) add("startsAt", "Enter a valid start date and time.");
  else if (requireFutureStart && startsAt.getTime() <= now.getTime()) {
    add("startsAt", "The start time must be in the future.");
  }

  let endsAt: Date | null = null;
  if (v.endsAt) {
    endsAt = zonedLocalToUtc(v.endsAt, timezone);
    if (!endsAt) add("endsAt", "Enter a valid end date and time.");
    else if (startsAt && endsAt.getTime() <= startsAt.getTime()) add("endsAt", "The end must be after the start.");
  }

  const location = v.location ? cleanText(v.location) : null;
  if (location && location.length > 120) add("location", "Max 120 characters.");

  const organizer = v.organizer ? cleanText(v.organizer) : null;
  if (organizer && organizer.length > 80) add("organizer", "Max 80 characters.");

  const note = v.note ? cleanText(v.note, true) : null;
  if (note && note.length > 280) add("note", "Max 280 characters.");

  if (Object.keys(errors).length > 0 || !link.ok || !startsAt) return { ok: false, errors };

  return {
    ok: true,
    data: {
      url: link.url,
      canonicalUrl: link.canonicalUrl,
      title,
      startsAt,
      endsAt,
      timezone,
      format: v.format ?? null,
      location: location || null,
      organizer: organizer || null,
      note: note || null,
      showAttribution: v.showAttribution,
      announceRequested: v.announceRequested,
    },
  };
}
