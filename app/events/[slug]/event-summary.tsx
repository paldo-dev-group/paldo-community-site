import Link from "next/link";
import { CalendarDays, MapPin, UserRound } from "lucide-react";
import { EventCover } from "@/components/site/event-cover";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { Profile } from "@/lib/auth/session";
import { coverView } from "@/lib/events/cover-view";
import { FORMAT_LABEL, STATUS_LABEL, formatEventWhen, hostnameOf, isPast } from "@/lib/events/present";
import type { EventPageData } from "@/lib/events/queries";
import { AttendancePanel } from "./attendance";

/** Event details from the design, shared by the drawer and the full page so the two never drift apart. */
export function EventSummary({ event, viewer, headingLevel }: { event: EventPageData; viewer: Profile | null; headingLevel: 1 | 2 }) {
  const cancelled = event.status === "cancelled";
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const SubHeading = headingLevel === 1 ? "h2" : "h3";
  const cover = coverView(event);
  return (
    <div className="flex flex-col gap-5">
      {event.viewerCanSeeNonPublic && (
        <p role="status" className="rounded-md border bg-muted p-3 text-sm">
          Only you and moderators can see this page. Status: <strong>{STATUS_LABEL[event.status]}</strong>.
        </p>
      )}
      {cancelled && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          This event was cancelled.
        </p>
      )}
      {event.coverPath && (
        <figure className="flex flex-col gap-1">
          <EventCover event={event} size="large" />
          {cover?.credit && (
            <figcaption className="text-xs text-muted-foreground">
              Cover image from{" "}
              <a href={cover.credit.href} target="_blank" rel="noopener noreferrer nofollow" className="underline">{cover.credit.hostname}</a>
            </figcaption>
          )}
        </figure>
      )}

      <header className="flex flex-col gap-1">
        {(event.format || event.isPaldoOrganized) && (
          <div className="mb-1 flex flex-wrap items-center gap-2">
            {event.format && <Badge variant="secondary">{FORMAT_LABEL[event.format]}</Badge>}
            {event.isPaldoOrganized && <Badge>Paldo</Badge>}
          </div>
        )}
        <Heading className={`text-2xl font-semibold text-highlight md:text-3xl ${cancelled ? "line-through" : ""}`}>{event.title}</Heading>
        {event.sharedBy && (
          <p className="text-sm text-muted-foreground"><em>Shared by</em> {viewer
            // Only members get the profile link: usernames stay out of what guests can read.
            ? <Link href={`/members/${event.sharedBy.username}`} className="text-foreground underline-offset-2 hover:underline">{event.sharedBy.displayName}</Link>
            : <span className="text-foreground">{event.sharedBy.displayName}</span>}</p>
        )}
      </header>

      <dl className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <dt><CalendarDays aria-hidden="true" className="mt-0.5 size-6" /><span className="sr-only">When</span></dt>
          <dd className="font-medium">
            <time dateTime={event.startsAt.toISOString()}>{formatEventWhen(event.startsAt, event.endsAt, event.timezone)}</time>
          </dd>
        </div>
        {event.organizer && (
          <div className="flex items-start gap-3">
            <dt><UserRound aria-hidden="true" className="mt-0.5 size-6" /><span className="sr-only">Organizer</span></dt>
            <dd className="font-medium">{event.organizer}</dd>
          </div>
        )}
        {event.location && (
          <div className="flex items-start gap-3">
            <dt><MapPin aria-hidden="true" className="mt-0.5 size-6" /><span className="sr-only">Where</span></dt>
            <dd className="font-medium">{event.location}</dd>
          </div>
        )}
      </dl>

      {event.note && (
        <section aria-labelledby="about-event">
          <SubHeading id="about-event" className="mb-1 text-sm font-semibold">About event</SubHeading>
          <p className="whitespace-pre-line">{event.note}</p>
        </section>
      )}

      {!cancelled && event.status === "published" && (
        <div className="flex flex-col items-start gap-1">
          <a href={`/events/${event.slug}/go`} target="_blank" rel="noopener noreferrer nofollow" className={buttonVariants({ size: "lg" })}>
            Open event page
          </a>
          <span className="text-xs text-muted-foreground">
            Opens {hostnameOf(event.url)} in a new tab. Paldo is not the organizer unless tagged.
          </span>
        </div>
      )}

      {!event.viewerCanSeeNonPublic && (
        <p className="text-sm">
          <a href={`/events/${event.slug}/calendar.ics`} className="underline underline-offset-2">Add to calendar (.ics)</a>
        </p>
      )}

      {!cancelled && !event.viewerCanSeeNonPublic && (
        <AttendancePanel headingLevel={headingLevel === 1 ? 2 : 3} eventId={event.id} slug={event.slug} viewer={viewer} open={event.status === "published" && !isPast(event.startsAt, event.endsAt)} />
      )}
    </div>
  );
}
