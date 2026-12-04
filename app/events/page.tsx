import { Search } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState, EventCard } from "@/components/site/event-card";
import { listPublicEvents } from "@/lib/events/queries";

export const metadata = { title: "Events" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function EventsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Events</h1>
        <Suspense fallback={null}>
          <Controls searchParams={searchParams} />
        </Suspense>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading events…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
      <p className="text-sm text-muted-foreground">
        Want these in your calendar?{" "}
        <a href="/calendar.ics" className="underline underline-offset-2">Subscribe to the calendar feed</a>.
      </p>
    </main>
  );
}

const pill = "inline-flex h-8 items-center rounded-[10px] px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

async function readParams(searchParams: SP) {
  await connection();
  const sp = await searchParams;
  const when: "upcoming" | "past" = one(sp.when) === "past" ? "past" : "upcoming";
  const q = (one(sp.q) ?? "").slice(0, 80);
  const fmt = one(sp.format);
  const format: "online" | "in_person" | "hybrid" | undefined = fmt === "online" || fmt === "in_person" || fmt === "hybrid" ? fmt : undefined;
  return { when, q, format };
}

async function Controls({ searchParams }: { searchParams: SP }) {
  const { when, q, format } = await readParams(searchParams);
  return (
    <div className="flex flex-1 flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <nav aria-label="Time" className="flex items-center gap-2">
        {(["upcoming", "past"] as const).map((w) => (
          <Link
            key={w}
            href={`/events?when=${w}`}
            aria-current={when === w ? "page" : undefined}
            className={`${pill} ${when === w ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
          >
            {w === "upcoming" ? "Upcoming" : "Past"}
          </Link>
        ))}
      </nav>
      <form method="get" role="search" className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="when" value={when} />
        <label htmlFor="format" className="sr-only">Format</label>
        <select id="format" name="format" defaultValue={format ?? ""} className="h-10 rounded-lg border bg-background px-2 text-sm">
          <option value="">Any format</option>
          <option value="online">Online</option>
          <option value="in_person">In person</option>
          <option value="hybrid">Hybrid</option>
        </select>
        <div className="flex h-10 w-full items-center rounded-[6px] bg-[#f8fafc] text-[#101225] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring sm:w-[310px]">
          <label htmlFor="q" className="sr-only">Search events</label>
          <input
            id="q" name="q" type="search" defaultValue={q} placeholder="Search.."
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-[#5b5f73]"
          />
          <button type="submit" aria-label="Search" className="flex h-full items-center px-3 focus-visible:outline-2 focus-visible:outline-ring">
            <Search aria-hidden="true" className="size-5" />
          </button>
        </div>
      </form>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: SP }) {
  const { when, q, format } = await readParams(searchParams);
  const events = await listPublicEvents({ when, q, format, limit: 50 });
  return events.length === 0
    ? <EmptyState title={q || format ? "No events match your search" : `No ${when} events`} />
    : <ul className="grid gap-4 md:grid-cols-2">{events.map((e) => <EventCard key={e.id} event={e} headingLevel={2} />)}</ul>;
}
