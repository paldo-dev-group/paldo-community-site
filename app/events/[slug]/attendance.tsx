import Link from "next/link";
import { Avatar } from "@/components/site/avatar";
import { Button } from "@/components/ui/button";
import { attendanceCounts, getMyAttendance, listAttendees } from "@/lib/attendance/service";
import type { Profile } from "@/lib/auth/session";
import { comingLabel } from "@/lib/events/present";
import { setAttendanceAction } from "./actions";

/** Guests see a count only; names and avatars are for signed-in members. */
export async function AttendancePanel({ eventId, slug, viewer, open, headingLevel = 2 }: { eventId: string; slug: string; viewer: Profile | null; open: boolean; headingLevel?: 2 | 3 }) {
  const counts = await attendanceCounts(eventId);
  const H = headingLevel === 2 ? "h2" : "h3";
  const Sub = headingLevel === 2 ? "h3" : "h4";

  if (!viewer) {
    return (
      <section aria-labelledby="attendance" className="flex flex-col gap-2">
        <H id="attendance" className="text-lg"><span className="text-2xl font-semibold">{counts.going}</span>{comingLabel(counts.going).slice(String(counts.going).length)}</H>
        {open && (
          <p className="text-sm text-muted-foreground">
            <Link href={`/sign-in?next=${encodeURIComponent(`/events/${slug}`)}`} className="underline">Sign in</Link> to say you&apos;re going and see who else is.
          </p>
        )}
      </section>
    );
  }

  const [mine, attendees] = await Promise.all([getMyAttendance(eventId, viewer.id), listAttendees(eventId)]);
  const going = attendees.filter((a) => a.status === "going");
  const notGoing = attendees.filter((a) => a.status === "not_going");

  const answerButton = (answer: "going" | "not_going", label: string) => (
    <Button type="submit" name="answer" value={answer} variant={mine === answer ? "default" : "outline"} size="sm" aria-pressed={mine === answer}>
      {label}
    </Button>
  );

  return (
    <section aria-labelledby="attendance" className="flex flex-col gap-3">
      <div>
        <H id="attendance" className="text-lg"><span className="text-2xl font-semibold">{counts.going}</span>{comingLabel(counts.going).slice(String(counts.going).length)}</H>
        <p className="text-sm text-muted-foreground">{counts.going} going · {counts.notGoing} not going</p>
      </div>

      {open ? (
        <form action={setAttendanceAction} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="slug" value={slug} />
          {answerButton("going", "Going")}
          {answerButton("not_going", "Not going")}
          {mine && <Button type="submit" name="answer" value="clear" variant="ghost" size="sm">Clear my answer</Button>}
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">Answers are closed because this event has ended.</p>
      )}
      <p className="text-xs text-muted-foreground">
        This is a heads-up for the community, not a registration. Please register on the organizer&apos;s page. Other signed-in members can see your answer.
      </p>

      {going.length > 0 && (
        <ul aria-label="Going" className="flex flex-col gap-2">
          {going.map((p) => (
            <li key={p.username}>
              <Link href={`/members/${p.username}`} className="inline-flex items-center gap-3 rounded-full pr-3 font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                <Avatar person={p} size={36} />
                {p.displayName}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {notGoing.length > 0 && (
        <div>
          <Sub className="mb-1 text-sm font-medium text-muted-foreground">Not going</Sub>
          <ul className="flex flex-wrap gap-2">
            {notGoing.map((p) => (
              <li key={p.username}>
                <Link href={`/members/${p.username}`} className="inline-flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm hover:bg-muted">
                  <Avatar person={p} size={24} />
                  {p.displayName}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
