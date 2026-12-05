import { Search } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState } from "@/components/site/event-card";
import { EventTimeline } from "@/components/site/event-timeline";
import { listEventSocial } from "@/lib/attendance/service";
import { getCurrentProfile } from "@/lib/auth/session";
import { listPublicEvents } from "@/lib/events/queries";

export const metadata = { title: "Events" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function EventsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="flex flex-col gap-4">
      <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Events</h1>
        <Suspense fallback={null}>
          <TimeToggle searchParams={searchParams} />
        </Suspense>
      </div>
      <Suspense fallback={null}>
        <SearchRow searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="mx-auto w-full max-w-4xl text-sm text-muted-foreground">Loading events…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
      <p className="mx-auto w-full max-w-4xl text-sm text-muted-foreground">
        Want these in your calendar?{" "}
        <a href="/calendar.ics" className="underline underline-offset-2">Subscribe to the calendar feed</a>.
      </p>
    </main>
  );
}

async function readParams(searchParams: SP) {
  await connection();
  const sp = await searchParams;
  const when: "upcoming" | "past" = one(sp.when) === "past" ? "past" : "upcoming";
  const q = (one(sp.q) ?? "").slice(0, 80);
  const fmt = one(sp.format);
  const format: "online" | "in_person" | "hybrid" | undefined = fmt === "online" || fmt === "in_person" || fmt === "hybrid" ? fmt : undefined;
  return { when, q, format };
}

/** Luma-style joined toggle. Links (not buttons) so each view has its own address. */
async function TimeToggle({ searchParams }: { searchParams: SP }) {
  const { when } = await readParams(searchParams);
  return (
    <nav aria-label="Time" className="inline-flex rounded-lg bg-muted p-1">
      {(["upcoming", "past"] as const).map((w) => (
        <Link
          key={w}
          href={`/events?when=${w}`}
          aria-current={when === w ? "page" : undefined}
          className={`rounded-md px-4 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${when === w ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          {w === "upcoming" ? "Upcoming" : "Past"}
        </Link>
      ))}
    </nav>
  );
}

async function SearchRow({ searchParams }: { searchParams: SP }) {
  const { when, q, format } = await readParams(searchParams);
  return (
    <form method="get" role="search" className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-2">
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
  );
}

async function Results({ searchParams }: { searchParams: SP }) {
  const { when, q, format } = await readParams(searchParams);
  const [events, viewer] = await Promise.all([listPublicEvents({ when, q, format, limit: 50 }), getCurrentProfile()]);
  if (events.length === 0) return <EmptyState title={q || format ? "No events match your search" : `No ${when} events`} />;
  const social = await listEventSocial(events.map((e) => e.id), viewer?.id ?? null);
  return <EventTimeline events={events} social={social} signedIn={Boolean(viewer)} />;
}
