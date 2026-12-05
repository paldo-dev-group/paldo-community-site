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
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <HomeContent />
      </Suspense>
    </main>
  );
}

/** Guests get the landing page; signed-in members go straight to what is coming up. */
async function HomeContent() {
  await connection();
  const viewer = await getCurrentProfile();
  return viewer ? <MemberHome viewerId={viewer.id} /> : <GuestLanding />;
}

async function MemberHome({ viewerId }: { viewerId: string }) {
  const events = await listPublicEvents({ when: "upcoming", limit: 6 });
  return (
    <section aria-labelledby="upcoming">
      <h1 id="upcoming" className="mb-4 text-2xl font-semibold tracking-tight">Upcoming Events</h1>
      {events.length === 0 ? (
        <EmptyState title="No upcoming events yet">Be the first to share one.</EmptyState>
      ) : (
        <>
          <EventTimeline events={events} social={await listEventSocial(events.map((e) => e.id), viewerId)} signedIn />
          <div className="mx-auto mt-2 w-full max-w-4xl">
            <Link href="/events" className={buttonVariants({ variant: "outline" })}>Browse all events</Link>
          </div>
        </>
      )}
    </section>
  );
}

const STEPS = [
  { title: "Share a link", text: "Found a tech event? Paste its link and we fill in the details." },
  { title: "We review and announce", text: "A moderator checks it, publishes it here and announces it in the Paldo Events WhatsApp group." },
  { title: "Go, then share", text: "Say you're going, and post photos and a recap afterwards." },
];

async function GuestLanding() {
  const events = await listPublicEvents({ when: "upcoming", limit: 3 });
  const social = await listEventSocial(events.map((e) => e.id), null);
  return (
    <div className="flex flex-col gap-16 pb-8">
      <section aria-labelledby="hero" className="mx-auto flex max-w-3xl flex-col items-center gap-6 pt-8 text-center md:pt-14">
        <h1 id="hero" className="text-4xl leading-tight font-bold tracking-tight md:text-6xl">
          Tech events in the Philippines, <span className="text-highlight">shared by the community.</span>
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          A community pushing forward, so everyone in tech can reach their goals in life.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/events" className={buttonVariants({ size: "lg" })}>Browse events</Link>
          <Link href="/sign-in" className={buttonVariants({ size: "lg", variant: "outline" })}>Sign in</Link>
        </div>
      </section>

      <section aria-labelledby="coming-up">
        <h2 id="coming-up" className="mx-auto mb-4 w-full max-w-4xl text-2xl font-semibold tracking-tight">Coming up</h2>
        {events.length === 0 ? (
          <EmptyState title="No upcoming events yet">Sign in to share the first one.</EmptyState>
        ) : (
          <>
            <EventTimeline events={events} social={social} signedIn={false} nested />
            <div className="mx-auto w-full max-w-4xl">
              <Link href="/events" className={buttonVariants({ variant: "outline" })}>See all events</Link>
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="how" className="mx-auto w-full max-w-4xl">
        <h2 id="how" className="mb-6 text-2xl font-semibold tracking-tight">How it works</h2>
        <ol aria-label="Steps" className="grid gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-2 rounded-xl border border-soft/25 bg-card p-5">
              <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{i + 1}</span>
              <h3 className="text-lg font-semibold text-highlight">{s.title}</h3>
              <p className="text-sm text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="gang" className="mx-auto flex w-full max-w-4xl flex-col items-start gap-3 rounded-xl border border-soft/25 bg-card p-6">
        <h2 id="gang" className="text-2xl font-semibold tracking-tight">The Paldo Gang</h2>
        <p className="max-w-xl text-muted-foreground">See who is in the community. Guests can browse the members who made their profile public.</p>
        <Link href="/members" className={buttonVariants({ variant: "outline" })}>Meet the Paldo Gang</Link>
      </section>
    </div>
  );
}
