import Link from "next/link";
import { EventCover } from "@/components/site/event-cover";
import { Badge } from "@/components/ui/badge";
import { FORMAT_LABEL, formatEventWhen, hostnameOf } from "@/lib/events/present";
import type { PublicEvent } from "@/lib/events/queries";

/** `headingLevel` follows the page: 3 under an h2 section (home), 2 directly under the page h1 (events list). */
export function EventCard({ event, headingLevel = 3 }: { event: PublicEvent; headingLevel?: 2 | 3 }) {
  const cancelled = event.status === "cancelled";
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <li>
      <Link
        href={`/events/${event.slug}`}
        className="block rounded-lg border bg-card p-4 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {/* The link already names the event, so the picture is decorative here. */}
        <EventCover event={event} size="thumb" className="mb-3" decorative />
        <div className="flex flex-wrap items-center gap-2">
          <Heading className={`text-base font-semibold ${cancelled ? "line-through" : ""}`}>{event.title}</Heading>
          {cancelled && <Badge variant="destructive">Cancelled</Badge>}
          {event.format && <Badge variant="secondary">{FORMAT_LABEL[event.format]}</Badge>}
          {event.isPaldoOrganized && <Badge>Paldo</Badge>}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {formatEventWhen(event.startsAt, event.endsAt, event.timezone)}
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {[event.location, hostnameOf(event.url)].filter(Boolean).join(" · ")}
        </p>
        {event.sharedBy && (
          <p className="mt-1 text-xs text-muted-foreground">Shared by {event.sharedBy.displayName}</p>
        )}
      </Link>
    </li>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed p-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-2 text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}
