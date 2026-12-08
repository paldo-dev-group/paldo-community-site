import Link from "next/link";
import { Link2, MapPin, UserRound, Video } from "lucide-react";
import { Avatar } from "@/components/site/avatar";
import { EventCover } from "@/components/site/event-cover";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { EventSocial } from "@/lib/attendance/service";
import { hostnameOf, isPast } from "@/lib/events/present";
import type { PublicEvent } from "@/lib/events/queries";
import { formatClock, formatDayShort } from "@/lib/events/timeline";
import { setAttendanceAction } from "@/app/events/[slug]/actions";

const none: EventSocial = { going: 0, mine: null, avatars: [] };

/**
 * One event in the list (Luma-style): time, title, where, who is going, and your answer.
 * The title is the link, stretched over the whole card so a click anywhere opens the details drawer; the Going and
 * Not going buttons sit above that link. Guests get the going count only (no buttons, no names).
 * Render under a day marker: the title is an h3 (h4 when the list sits under a section heading).
 * `showDate` adds the day to the time line, for lists with no day markers (the landing page).
 */
export function EventCard({ event, social = none, signedIn = false, headingLevel = 3, showDate = false }: { event: PublicEvent; social?: EventSocial; signedIn?: boolean; headingLevel?: 3 | 4; showDate?: boolean }) {
  const Heading = headingLevel === 4 ? "h4" : "h3";
  const cancelled = event.status === "cancelled";
  const open = event.status === "published" && !isPast(event.startsAt, event.endsAt);
  const host = hostnameOf(event.url);
  const place = event.location || (event.format === "online" ? "Online" : "");
  const PlaceIcon = event.format === "online" ? Video : MapPin;
  return (
    <li className="relative flex gap-4 rounded-xl border border-soft/25 bg-card p-4 transition-colors hover:bg-muted/60 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="text-sm text-muted-foreground">
          {showDate && `${formatDayShort(event.startsAt, event.timezone)} · `}{formatClock(event.startsAt, event.timezone)} <span className="text-xs">{event.timezone}</span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Heading className={`text-xl font-semibold leading-snug text-highlight ${cancelled ? "line-through" : ""}`}>
            <Link href={`/events/${event.slug}`} className="line-clamp-2 outline-none after:absolute after:inset-0 after:rounded-xl">{event.title}</Link>
          </Heading>
          {cancelled && <Badge variant="destructive">Cancelled</Badge>}
          {event.isPaldoOrganized && <Badge>Paldo</Badge>}
        </div>
        {event.organizer && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <UserRound aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">By {event.organizer}</span>
          </p>
        )}
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Link2 aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{host}{event.sharedBy ? ` · shared by ${event.sharedBy.displayName}` : ""}</span>
        </p>
        {place && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <PlaceIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{place}</span>
          </p>
        )}
        <AnswerRow event={event} social={social} signedIn={signedIn} open={open} />
      </div>
      <div className="w-24 shrink-0 self-start sm:w-[120px]">
        {/* The link already names the event, so the picture is decorative here. */}
        <EventCover event={event} size="thumb" decorative square />
      </div>
    </li>
  );
}

const statusStyle = { going: "bg-emerald-700 text-white", not_going: "bg-muted text-foreground" } as const;

function AnswerRow({ event, social, signedIn, open }: { event: PublicEvent; social: EventSocial; signedIn: boolean; open: boolean }) {
  const { going, mine, avatars } = social;
  const more = going - avatars.length;
  return (
    <div className="pointer-events-none relative z-10 mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
      {signedIn && mine && (
        <span className={`pointer-events-auto rounded-md px-2 py-0.5 text-xs font-semibold ${statusStyle[mine]}`}>
          <span className="sr-only">Your answer: </span><span>{mine === "going" ? "Going" : "Not going"}</span>
        </span>
      )}
      {signedIn && !mine && open && (
        <form action={setAttendanceAction} className="pointer-events-auto flex gap-2">
          <input type="hidden" name="eventId" value={event.id} />
          <input type="hidden" name="slug" value={event.slug} />
          <Button type="submit" name="answer" value="going" variant="outline" size="sm" aria-label={`Going to ${event.title}`}>Going</Button>
          <Button type="submit" name="answer" value="not_going" variant="outline" size="sm" aria-label={`Not going to ${event.title}`}>Not going</Button>
        </form>
      )}
      {going > 0 && (signedIn ? (
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="flex -space-x-2">
            {avatars.map((p, i) => <span key={i} className="rounded-full ring-2 ring-card"><Avatar person={p} size={24} /></span>)}
          </span>
          {more > 0 && <span aria-hidden="true" className="rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">+{more}</span>}
          <span className="sr-only">{going} going</span>
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">{going} going</span>
      ))}
    </div>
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
