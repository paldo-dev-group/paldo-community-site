// Turns submitted FormData into the raw shape parseEventInput validates.
export const EVENT_FIELDS = ["url", "title", "startsAt", "endsAt", "timezone", "format", "location", "organizer", "note"] as const;

export type EventFormValues = Record<(typeof EVENT_FIELDS)[number], string> & {
  showAttribution: boolean;
  announceRequested: boolean;
};

export function eventFormToRaw(fd: FormData) {
  const raw: Record<string, unknown> = {};
  for (const k of EVENT_FIELDS) {
    const v = fd.get(k);
    raw[k] = typeof v === "string" ? v : "";
  }
  raw.showAttribution = fd.get("showAttribution") === "on";
  raw.announceRequested = fd.get("announceRequested") === "on";
  return raw as Omit<EventFormValues, never>;
}

export type EventFormState = {
  errors?: Partial<Record<string, string[]>>;
  values?: EventFormValues;
  message?: string;
};
