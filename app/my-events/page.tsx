import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState } from "@/components/site/event-card";
import { EventCover } from "@/components/site/event-cover";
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
    <main className="mx-auto w-full max-w-3xl flex flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">My events</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <MyEvents searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const NOTICE: Record<string, string> = {
  updated: "Your changes were saved.",
  resubmitted: "Thanks! Your event was sent back for review.",
  revision_created: "Your change was sent to a moderator. The live version stays as is until it's approved.",
};

async function MyEvents({ searchParams }: { searchParams: SP }) {
  await connection();
  const profile = await requireProfile();
  const sp = await searchParams;
  const [events, cancelledGoing] = await Promise.all([listMyEvents(profile.id), listCancelledGoing(profile.id)]);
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
            {cancelledGoing.map((e) => <li key={e.id}><Link href={`/events/${e.slug}`} className="underline">{e.title}</Link> ({formatEventWhen(e.startsAt, null, e.timezone)})</li>)}
          </ul>
        </section>
      )}

      {events.length === 0 ? (
        <EmptyState title="You haven't shared an event yet">
          <Link href="/share" className="underline">Share your first one</Link>.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {events.map((e) => {
            const canEdit = ["pending_review", "changes_requested", "published"].includes(e.status);
            return (
              <li key={e.id} className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row">
                <div className="w-full shrink-0 sm:w-40"><EventCover event={e} size="thumb" /></div>
                <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/events/${e.slug}`} className="font-semibold hover:underline">{e.title}</Link>
                  <Badge variant={STATUS_TONE[e.status]}>{STATUS_LABEL[e.status]}</Badge>
                  {e.pendingRevision && <Badge variant="outline">Edit awaiting review</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatEventWhen(e.startsAt, e.endsAt, e.timezone)}
                </p>
                {e.feedback?.reason && (e.status === "changes_requested" || e.status === "rejected") && (
                  <p className="mt-2 rounded-md bg-muted p-2 text-sm">
                    <strong>Moderator note:</strong> {e.feedback.reason}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {canEdit && (
                    <Link href={`/my-events/${e.id}/edit`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      {e.status === "changes_requested" ? "Edit and resubmit" : "Edit"}
                    </Link>
                  )}
                  {e.status === "pending_review" && (
                    <form action={withdrawAction}>
                      <input type="hidden" name="eventId" value={e.id} />
                      <Button type="submit" variant="outline" size="sm">Withdraw</Button>
                    </form>
                  )}
                  {e.status === "published" && (
                    <form action={cancelAction}>
                      <input type="hidden" name="eventId" value={e.id} />
                      <Button type="submit" variant="destructive" size="sm">Mark cancelled</Button>
                    </form>
                  )}
                </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
