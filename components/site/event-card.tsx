import Link from "next/link";
import { EventCover } from "@/components/site/event-cover";
import { Badge } from "@/components/ui/badge";
import { FORMAT_LABEL, formatEventWhen, hostnameOf } from "@/lib/events/present";
import type { PublicEvent } from "@/lib/events/queries";

/** `headingLevel` follows the page: 3 under an h2 section, 2 directly under the page h1 (home and events list). */
export function EventCard({ event, headingLevel = 3 }: { event: PublicEvent; headingLevel?: 2 | 3 }) {
  const cancelled = event.status === "cancelled";
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <li>
      <Link
        href={`/events/${event.slug}`}
        className="flex h-full flex-col overflow-hidden rounded-md border border-foreground/90 bg-background transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:flex-row"
      >
        {/* The link already names the event, so the picture is decorative here. */}
        <div className="sm:w-[31%] sm:shrink-0">
          <EventCover event={event} size="thumb" decorative fill />
        </div>
        <div className="min-w-0 flex-1 p-3 sm:p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Heading className={`line-clamp-2 text-xl font-medium text-highlight ${cancelled ? "line-through" : ""}`}>{event.title}</Heading>
            {cancelled && <Badge variant="destructive">Cancelled</Badge>}
            {event.format && <Badge variant="secondary">{FORMAT_LABEL[event.format]}</Badge>}
            {event.isPaldoOrganized && <Badge>Paldo</Badge>}
          </div>
          <p className="mt-1 text-sm">{formatEventWhen(event.startsAt, event.endsAt, event.timezone)}</p>
          <p className="mt-1 text-sm">{[event.location, hostnameOf(event.url)].filter(Boolean).join(" · ")}</p>
          {event.sharedBy && <p className="mt-1 text-sm">shared by {event.sharedBy.displayName}</p>}
        </div>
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
