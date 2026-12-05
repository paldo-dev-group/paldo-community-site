import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState } from "@/components/site/event-card";
import { EventTimeline } from "@/components/site/event-timeline";
import { buttonVariants } from "@/components/ui/button";
import { listEventSocial } from "@/lib/attendance/service";
import { getCurrentProfile } from "@/lib/auth/session";
import { listPublicEvents } from "@/lib/events/queries";

export default function Home() {
  return (
    <main>
      <section aria-labelledby="upcoming">
        <h1 id="upcoming" className="mb-4 text-2xl font-semibold tracking-tight">Upcoming Events</h1>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading events…</p>}>
          <Upcoming />
        </Suspense>
      </section>
    </main>
  );
}

async function Upcoming() {
  await connection();
  const [events, viewer] = await Promise.all([listPublicEvents({ when: "upcoming", limit: 6 }), getCurrentProfile()]);
  if (events.length === 0) {
    return <EmptyState title="No upcoming events yet">Be the first to share one.</EmptyState>;
  }
  return (
    <>
      <EventTimeline events={events} social={await listEventSocial(events.map((e) => e.id), viewer?.id ?? null)} signedIn={Boolean(viewer)} />
      <div className="mx-auto mt-2 w-full max-w-4xl">
        <Link href="/events" className={buttonVariants({ variant: "outline" })}>Browse all events</Link>
      </div>
    </>
  );
}
