import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState, EventCard } from "@/components/site/event-card";
import { buttonVariants } from "@/components/ui/button";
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
  const events = await listPublicEvents({ when: "upcoming", limit: 6 });
  if (events.length === 0) {
    return <EmptyState title="No upcoming events yet">Be the first to share one.</EmptyState>;
  }
  return (
    <>
      <ul className="grid gap-4 md:grid-cols-2">{events.map((e) => <EventCard key={e.id} event={e} headingLevel={2} />)}</ul>
      <div className="mt-6">
        <Link href="/events" className={buttonVariants({ variant: "outline" })}>Browse all events</Link>
      </div>
    </>
  );
}
