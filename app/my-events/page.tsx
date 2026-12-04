import { Pencil, X } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ActionDialog } from "@/components/site/action-dialog";
import { EmptyState } from "@/components/site/event-card";
import { EventCover } from "@/components/site/event-cover";
import { ListControls } from "@/components/site/list-controls";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireProfile } from "@/lib/auth/session";
import { STATUS_LABEL, STATUS_TONE, formatEventWhen } from "@/lib/events/present";
import { listMyEvents } from "@/lib/events/queries";
import { listCancelledGoing } from "@/lib/attendance/service";
import { cancelAction, withdrawAction } from "./actions";

export const metadata = { title: "My events" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;

export default function MyEventsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">My events</h1>
        <Suspense fallback={null}>
          <Controls searchParams={searchParams} />
        </Suspense>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <MyEvents searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const VIEWS = [["all", "All"], ["review", "In review"], ["published", "Published"]] as const;
type View = (typeof VIEWS)[number][0];
const IN_REVIEW = ["pending_review", "changes_requested"];

async function readParams(searchParams: SP) {
  await connection();
  const sp = await searchParams;
  const v = Array.isArray(sp.view) ? sp.view[0] : sp.view;
  const view: View = v === "review" || v === "published" ? v : "all";
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q) ?? "";
  return { sp, view, q: q.slice(0, 80) };
}

async function Controls({ searchParams }: { searchParams: SP }) {
  await requireProfile();
  const { view, q } = await readParams(searchParams);
  return <ListControls basePath="/my-events" views={VIEWS} view={view} q={q} navLabel="My events filter" searchLabel="Search my events" />;
}

const NOTICE: Record<string, string> = {
  updated: "Your changes were saved.",
  resubmitted: "Thanks! Your event was sent back for review.",
  revision_created: "Your change was sent to a moderator. The live version stays as is until it's approved.",
};

async function MyEvents({ searchParams }: { searchParams: SP }) {
  const profile = await requireProfile();
  const { sp, view, q } = await readParams(searchParams);
  const [allEvents, cancelledGoing] = await Promise.all([listMyEvents(profile.id), listCancelledGoing(profile.id)]);
  const events = allEvents.filter((e) =>
    (view === "all" || (view === "review" ? IN_REVIEW.includes(e.status) : e.status === "published")) &&
    e.title.toLowerCase().includes(q.trim().toLowerCase()));
  const edited = typeof sp.edited === "string" ? NOTICE[sp.edited] : undefined;

  return (
    <>
      {sp.shared && (
        <p role="status" className="rounded-md border bg-muted p-3 text-sm">
          Thanks! Your event is waiting for a moderator to review it.
          {sp.duplicate && " It looks similar to an event that's already shared; the moderator will take a look."}
        </p>
      )}
      {sp.coverFailed && (
        <p role="status" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          Your event was saved, but the cover image couldn&apos;t be. You can add it again by editing the event.
        </p>
      )}
      {edited && <p role="status" className="rounded-md border bg-muted p-3 text-sm">{edited}</p>}

      {cancelledGoing.length > 0 && (
        <section aria-labelledby="cancelled-going" role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <h2 id="cancelled-going" className="font-semibold">Cancelled events you were going to</h2>
          <ul className="mt-1 list-disc pl-5">
            {cancelledGoing.map((e) => <li key={e.id}><a href={`/events/${e.slug}`} className="underline">{e.title}</a> ({formatEventWhen(e.startsAt, null, e.timezone)})</li>)}
          </ul>
        </section>
      )}

      {allEvents.length === 0 ? (
        <EmptyState title="You haven't shared an event yet">
          <Link href="/share" className="underline">Share your first one</Link>.
        </EmptyState>
      ) : events.length === 0 ? (
        <EmptyState title="No events match" />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {events.map((e) => {
            const canEdit = ["pending_review", "changes_requested", "published"].includes(e.status);
            return (
              <li key={e.id}>
                <article className="flex h-full flex-col overflow-hidden rounded-md border border-foreground/90 bg-background sm:flex-row">
                  <div className="sm:w-[31%] sm:shrink-0"><EventCover event={e} size="thumb" decorative fill /></div>
                  <div className="min-w-0 flex-1 p-3 sm:p-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="line-clamp-2 text-xl font-medium text-highlight">
                        <a href={`/events/${e.slug}`} className="hover:underline focus-visible:outline-2 focus-visible:outline-ring">{e.title}</a>
                      </h2>
                      <Badge variant={STATUS_TONE[e.status]}>{STATUS_LABEL[e.status]}</Badge>
                      {e.pendingRevision && <Badge variant="outline">Edit awaiting review</Badge>}
                    </div>
                    <p className="mt-1 text-sm">{formatEventWhen(e.startsAt, e.endsAt, e.timezone)}</p>
                    {e.location && <p className="mt-1 text-sm">{e.location}</p>}
                    {e.feedback?.reason && (e.status === "changes_requested" || e.status === "rejected") && (
                      <p className="mt-2 rounded-md bg-muted p-2 text-sm">
                        <strong>Moderator note:</strong> {e.feedback.reason}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {canEdit && (e.status === "changes_requested" ? (
                        <Link href={`/my-events/${e.id}/edit`} className={buttonVariants({ variant: "outline", size: "sm" })}>Edit and resubmit</Link>
                      ) : (
                        <Link href={`/my-events/${e.id}/edit`} aria-label="Edit event" title="Edit event"
                          className="rounded p-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                          <Pencil aria-hidden="true" className="size-6" />
                        </Link>
                      ))}
                      {e.status === "pending_review" && (
                        <ActionDialog label="Withdraw event" title="Withdraw this event" icon={<X aria-hidden="true" className="size-6" />}>
                          <p className="text-sm">Moderators will stop reviewing this event.</p>
                          <form action={withdrawAction}>
                            <input type="hidden" name="eventId" value={e.id} />
                            <Button type="submit" variant="outline">Withdraw</Button>
                          </form>
                        </ActionDialog>
                      )}
                      {e.status === "published" && (
                        <ActionDialog label="Mark event as cancelled" title="Mark this event as cancelled" icon={<X aria-hidden="true" className="size-6" />}>
                          <p className="text-sm">The event stays on the site marked as cancelled. Members who said they were going will see it on their My events page.</p>
                          <form action={cancelAction}>
                            <input type="hidden" name="eventId" value={e.id} />
                            <Button type="submit" variant="destructive">Mark cancelled</Button>
                          </form>
                        </ActionDialog>
                      )}
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
