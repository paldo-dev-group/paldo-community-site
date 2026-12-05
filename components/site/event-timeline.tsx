import { EventCard } from "@/components/site/event-card";
import type { EventSocial } from "@/lib/attendance/service";
import type { PublicEvent } from "@/lib/events/queries";
import { groupByDay } from "@/lib/events/timeline";

/**
 * Events under day markers, like Luma's list: date and weekday on the left, a dotted line, the day's cards on the right
 * (the date sits above the cards on a phone). Expects `events` already sorted. Day markers are h2, card titles h3.
 */
export function EventTimeline({ events, social, signedIn }: { events: PublicEvent[]; social: Map<string, EventSocial>; signedIn: boolean }) {
  const groups = groupByDay(events, new Date());
  return (
    <ol className="mx-auto flex w-full max-w-4xl flex-col">
      {groups.map((g) => (
        <li key={g.key} className="md:grid md:grid-cols-[8.5rem_1fr]">
          <h2 className="pb-3 md:pt-1">
            <span className="block text-base font-semibold">{g.date}<span className="sr-only">, </span></span>
            <span className="block text-base text-muted-foreground">{g.weekday}</span>
          </h2>
          <div className="relative pb-8 md:pl-8 md:before:absolute md:before:top-2 md:before:bottom-0 md:before:left-0 md:before:border-l md:before:border-dashed md:before:border-soft/40 md:after:absolute md:after:top-2.5 md:after:-left-[3px] md:after:size-[7px] md:after:rounded-full md:after:bg-soft/60">
            <ul className="flex flex-col gap-4">
              {g.items.map((e) => <EventCard key={e.id} event={e} social={social.get(e.id)} signedIn={signedIn} />)}
            </ul>
          </div>
        </li>
      ))}
    </ol>
  );
}
