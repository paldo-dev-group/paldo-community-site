import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Link2, ShieldCheck, Ticket } from "lucide-react";
import { Benefits } from "@/components/landing/benefits";
import { JoinCta } from "@/components/landing/join-cta";
import { ProfileShowcase } from "@/components/landing/profile-showcase";
import { Purpose } from "@/components/landing/purpose";
import { EmptyState, EventCard } from "@/components/site/event-card";
import { EventTimeline } from "@/components/site/event-timeline";
import { SlotMachine } from "@/components/site/slot-machine";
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
  { icon: Link2, title: "Share a link", text: "Found a tech event? Paste its link and we fill in the details." },
  { icon: ShieldCheck, title: "We review and announce", text: "A moderator checks it, publishes it here and announces it in the Paldo Events WhatsApp group." },
  { icon: Ticket, title: "Go, then share", text: "Say you're going, and post photos and a recap afterwards." },
];

const FAQ = [
  { q: "Is it free to join?", a: "Yes. Joining the Paldo Developers Group and using this site is free." },
  { q: "How do I register?", a: "Sign in with your Google or GitHub account, pick a username and accept the community guidelines. There is no password to remember." },
  { q: "Who can see my profile?", a: "Your profile is visible to signed-in members. You choose whether to also make it public, and whether to appear in the Paldo Gang directory. Attendee names are shown to members only." },
  { q: "How do I get my event into the WhatsApp group?", a: "Share the link here. A moderator reviews it, publishes it and posts the announcement for you. You never need to share your WhatsApp account." },
];

async function GuestLanding() {
  const events = await listPublicEvents({ when: "upcoming", limit: 4 });
  const social = await listEventSocial(events.map((e) => e.id), null);
  const card = "rounded-2xl border border-soft/25 bg-card";
  return (
    <div className="flex flex-col gap-24 overflow-x-clip pb-8 md:gap-32">
      <section aria-labelledby="hero" className="mx-auto grid w-full items-center gap-10 overflow-x-clip pt-8 md:grid-cols-[1.1fr_1fr] md:gap-12 md:pt-14">
        <div className="flex flex-col items-center gap-6 text-center md:items-start md:text-left">
          <p className="rounded-full border border-soft/30 px-3 py-1 text-sm text-soft">Paldo Developers Group · Philippines</p>
          <h1 id="hero" className="text-4xl leading-tight font-bold tracking-tight md:text-6xl">
            Join the tech community that <span className="text-highlight">grows together.</span>
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">
            Whether you are just starting out or years into your career, this is your place to find events, meet people and show your work. Register for free and join the Paldo Gang.
          </p>
          <div className="flex flex-wrap justify-center gap-3 md:justify-start">
            <Link href="/sign-in" className={buttonVariants({ size: "lg" })}>Join the community</Link>
            <Link href="/events" className={buttonVariants({ size: "lg", variant: "outline" })}>Browse events</Link>
          </div>
          <p className="text-sm text-muted-foreground">Free. Sign in with Google or GitHub in under a minute.</p>
        </div>
        <SlotMachine />
      </section>

      <Purpose />

      <Benefits />

      <ProfileShowcase />

      <section aria-labelledby="coming-up">
        <h2 id="coming-up" className="mb-6 text-3xl font-bold tracking-tight md:text-4xl">Upcoming in tech</h2>
        {events.length === 0 ? (
          <EmptyState title="No upcoming events yet">Join and share the first one.</EmptyState>
        ) : (
          <>
            <ul className="grid gap-4 lg:grid-cols-2">
              {events.map((e) => <EventCard key={e.id} event={e} social={social.get(e.id)} signedIn={false} showDate />)}
            </ul>
            <div className="mt-6">
              <Link href="/events" className={buttonVariants({ variant: "outline" })}>See all events</Link>
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="how">
        <h2 id="how" className="mb-8 text-3xl font-bold tracking-tight md:text-4xl">How it works</h2>
        <ol aria-label="Steps" className="grid gap-5 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className={`${card} flex flex-col gap-3 p-6`}>
              <div className="flex items-center justify-between">
                <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-xl bg-highlight text-[#101225]"><Icon className="size-6" /></span>
                <span aria-hidden="true" className="font-logo text-4xl text-soft/40">{String(i + 1).padStart(2, "0")}</span>
              </div>
              <h3 className="text-xl font-semibold text-highlight">{title}</h3>
              <p className="text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="gang" className={`${card} flex flex-col items-start gap-4 p-8 md:flex-row md:items-center md:justify-between md:p-10`}>
        <div className="flex max-w-2xl flex-col gap-3">
          <h2 id="gang" className="text-3xl font-bold tracking-tight md:text-4xl">Who&apos;s inside the community</h2>
          <p className="text-lg text-muted-foreground">Developers, designers, students and organizers from across the Philippines. See the people behind the Paldo Gang. Guests can browse the members who made their profile public.</p>
        </div>
        <Link href="/members" className={buttonVariants({ size: "lg", variant: "outline" })}>See who&apos;s inside</Link>
      </section>

      <section aria-labelledby="faq" className="grid gap-8 lg:grid-cols-[1fr_2fr] lg:gap-16">
        <h2 id="faq" className="text-3xl font-bold tracking-tight md:text-4xl">Questions</h2>
        <div className="flex flex-col gap-3">
          {FAQ.map(({ q, a }) => (
            <details key={q} className={`${card} px-5 py-4`}>
              <summary className="cursor-pointer text-lg font-medium">{q}</summary>
              <p className="mt-2 text-muted-foreground">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <JoinCta />
    </div>
  );
}
