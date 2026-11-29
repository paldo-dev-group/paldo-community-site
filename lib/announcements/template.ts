import { cleanText } from "@/lib/validation/event";

// Server-generated WhatsApp text (plan §10.5). Members never supply message text.

export type MessageType = "new_event" | "update" | "cancelled";

export type MessageEvent = {
  slug: string;
  title: string;
  startsAt: Date;
  timezone: string;
  format: "online" | "in_person" | "hybrid" | null;
  location: string | null;
  note: string | null;
};

const HEADERS: Record<MessageType, string> = {
  new_event: "🚀 NEW EVENT ON PALDO",
  update: "📝 EVENT UPDATED",
  cancelled: "⚠️ EVENT CANCELLED",
};

const FORMAT_LABEL = { online: "Online", in_person: "In person", hybrid: "Hybrid" } as const;

export function eventPageUrl(appUrl: string, slug: string): string {
  return `${appUrl.replace(/\/+$/, "")}/events/${slug}`;
}

function formatWhen(startsAt: Date, timeZone: string): string {
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", month: "short", day: "numeric", year: "numeric",
  }).format(startsAt);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone, hour: "numeric", minute: "2-digit",
  }).format(startsAt);
  return `${date} · ${time} ${timeZone}`;
}

export function buildMessage(type: MessageType, event: MessageEvent, appUrl: string): string {
  const where = [event.format ? FORMAT_LABEL[event.format] : null, event.location]
    .filter(Boolean).join(" · ");

  const lines: string[] = [
    HEADERS[type], "",
    cleanText(event.title), "",
    `📅 ${formatWhen(event.startsAt, event.timezone)}`,
  ];
  if (where) lines.push(`📍 ${cleanText(where)}`);
  if (type !== "cancelled" && event.note) lines.push("", cleanText(event.note, true));
  lines.push("");
  lines.push(type === "cancelled" ? "Details:" : "👥 Going? Mark your attendance and see who else is coming:");
  lines.push(eventPageUrl(appUrl, event.slug));
  return lines.join("\n");
}

/** Opens WhatsApp with the text prefilled; a person picks the group and presses Send. */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
