import Link from "next/link";
import { Avatar } from "@/components/site/avatar";
import { Button } from "@/components/ui/button";
import { attendanceCounts, getMyAttendance, listAttendees } from "@/lib/attendance/service";
import type { Profile } from "@/lib/auth/session";
import { setAttendanceAction } from "./actions";

/** Guests see a count only; names and avatars are for signed-in members. */
export async function AttendancePanel({ eventId, slug, viewer, open }: { eventId: string; slug: string; viewer: Profile | null; open: boolean }) {
  const counts = await attendanceCounts(eventId);

  if (!viewer) {
    return (
      <section aria-labelledby="attendance" className="flex flex-col gap-2 rounded-lg border p-4">
        <h2 id="attendance" className="font-semibold">{counts.going} going</h2>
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
    <section aria-labelledby="attendance" className="flex flex-col gap-3 rounded-lg border p-4">
      <h2 id="attendance" className="font-semibold">{counts.going} going · {counts.notGoing} not going</h2>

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

      {[["Going", going], ["Not going", notGoing]].map(([title, list]) => {
        const people = list as typeof attendees;
        if (people.length === 0) return null;
        return (
          <div key={title as string}>
            <h3 className="mb-1 text-sm font-medium">{title as string}</h3>
            <ul className="flex flex-wrap gap-2">
              {people.map((p) => (
                <li key={p.username}>
                  <Link href={`/members/${p.username}`} className="inline-flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm hover:bg-muted">
                    <Avatar person={p} size={24} />
                    {p.displayName}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
