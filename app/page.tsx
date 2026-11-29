import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState, EventCard } from "@/components/site/event-card";
import { buttonVariants } from "@/components/ui/button";
import { listPublicEvents } from "@/lib/events/queries";

export default function Home() {
  return (
    <main className="flex flex-col gap-6">
      <section>
        <h1 className="text-2xl font-bold tracking-tight">Tech events from the Paldo community</h1>
        <p className="mt-2 text-muted-foreground">
          Found a talk, meetup or workshop? Share the link so everyone knows about it.
        </p>
        <div className="mt-4 flex gap-2">
          <Link href="/share" className={buttonVariants()}>Share an event</Link>
          <Link href="/events" className={buttonVariants({ variant: "outline" })}>Browse all</Link>
        </div>
      </section>
      <section aria-labelledby="upcoming">
        <h2 id="upcoming" className="mb-3 text-lg font-semibold">Coming up</h2>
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
  return <ul className="flex flex-col gap-3">{events.map((e) => <EventCard key={e.id} event={e} />)}</ul>;
}
