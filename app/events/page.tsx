import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState, EventCard } from "@/components/site/event-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listPublicEvents } from "@/lib/events/queries";

export const metadata = { title: "Events" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function EventsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">Events</h1>
      <p className="text-sm text-muted-foreground">
        Want these in your calendar?{" "}
        <a href="/calendar.ics" className="underline underline-offset-2">Subscribe to the calendar feed</a>.
      </p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading events…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Results({ searchParams }: { searchParams: SP }) {
  await connection();
  const sp = await searchParams;
  const when = one(sp.when) === "past" ? "past" : "upcoming";
  const q = (one(sp.q) ?? "").slice(0, 80);
  const fmt = one(sp.format);
  const format = fmt === "online" || fmt === "in_person" || fmt === "hybrid" ? fmt : undefined;
  const events = await listPublicEvents({ when, q, format, limit: 50 });

  return (
    <>
      <form method="get" role="search" className="flex flex-wrap items-center gap-2">
        <label htmlFor="q" className="sr-only">Search events</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Search by title" className="max-w-xs" />
        <label htmlFor="format" className="sr-only">Format</label>
        <select id="format" name="format" defaultValue={format ?? ""} className="h-10 rounded-lg border bg-background px-2 text-sm">
          <option value="">Any format</option>
          <option value="online">Online</option>
          <option value="in_person">In person</option>
          <option value="hybrid">Hybrid</option>
        </select>
        <input type="hidden" name="when" value={when} />
        <Button type="submit" variant="secondary">Search</Button>
      </form>
      <nav aria-label="Time" className="flex gap-2">
        {(["upcoming", "past"] as const).map((w) => (
          <Link
            key={w}
            href={`/events?when=${w}`}
            aria-current={when === w ? "page" : undefined}
            className={buttonVariants({ variant: when === w ? "default" : "outline", size: "sm" })}
          >
            {w === "upcoming" ? "Upcoming" : "Past"}
          </Link>
        ))}
      </nav>
      {events.length === 0
        ? <EmptyState title={q || format ? "No events match your search" : `No ${when} events`} />
        : <ul className="flex flex-col gap-3">{events.map((e) => <EventCard key={e.id} event={e} headingLevel={2} />)}</ul>}
    </>
  );
}
