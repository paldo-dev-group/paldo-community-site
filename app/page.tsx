import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Camera, CalendarDays, Heart, IdCard, Megaphone, Share2, Users } from "lucide-react";
import { EmptyState } from "@/components/site/event-card";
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
  { title: "Share a link", text: "Found a tech event? Paste its link and we fill in the details." },
  { title: "We review and announce", text: "A moderator checks it, publishes it here and announces it in the Paldo Events WhatsApp group." },
  { title: "Go, then share", text: "Say you're going, and post photos and a recap afterwards." },
];

const BENEFITS = [
  { icon: CalendarDays, title: "Every tech event in one place", text: "Meetups, workshops, conferences and hackathons, shared by people who actually go." },
  { icon: Users, title: "See who is going", text: "Say you're going and see which community members will be there, so you never walk in alone." },
  { icon: Megaphone, title: "Announced to the group", text: "Approved events are announced in the Paldo Events WhatsApp group for you." },
  { icon: Share2, title: "Share events you find", text: "Paste a link and we fill in the details. Help others discover what you discovered." },
  { icon: Camera, title: "Photo recaps", text: "Post photos and a recap after an event and keep the memories of the community." },
  { icon: IdCard, title: "A profile that works for you", text: "Show who you are, what you build and where to find you, in one page." },
];

const AUDIENCE = ["Students", "Career shifters", "Developers and engineers", "Designers and creators", "Founders", "Event organizers"];

const FAQ = [
  { q: "Is it free to join?", a: "Yes. Joining the Paldo Developers Group and using this site is free." },
  { q: "How do I register?", a: "Sign in with your Google or GitHub account, pick a username and accept the community guidelines. There is no password to remember." },
  { q: "Who can see my profile?", a: "Your profile is visible to signed-in members. You choose whether to also make it public, and whether to appear in the Paldo Gang directory. Attendee names are shown to members only." },
  { q: "How do I get my event into the WhatsApp group?", a: "Share the link here. A moderator reviews it, publishes it and posts the announcement for you. You never need to share your WhatsApp account." },
];

const PROFILE_POINTS = [
  "Your photo, role and a short headline",
  "Skills and what you are working on",
  "Links to GitHub, LinkedIn, your portfolio and other platforms",
  "Events you shared and attended, and your recaps",
];

async function GuestLanding() {
  const events = await listPublicEvents({ when: "upcoming", limit: 4 });
  const social = await listEventSocial(events.map((e) => e.id), null);
  const card = "rounded-xl border border-soft/25 bg-card p-6";
  return (
    <div className="flex flex-col gap-16 pb-8">
      <section aria-labelledby="hero" className="mx-auto grid w-full max-w-6xl overflow-x-clip items-center gap-10 pt-8 md:grid-cols-[1.1fr_1fr] md:gap-12 md:pt-14">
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

      <section aria-labelledby="purpose" className="mx-auto grid w-full max-w-4xl gap-4 md:grid-cols-2">
        <h2 id="purpose" className="sr-only">Our vision and mission</h2>
        <div className={card}>
          <h3 className="text-lg font-semibold text-highlight">Our vision</h3>
          <p className="mt-2 text-muted-foreground">A Filipino tech community where everyone, from first-timer to veteran, can reach their goals in life, and where no one has to grow alone.</p>
        </div>
        <div className={card}>
          <h3 className="text-lg font-semibold text-highlight">Our mission</h3>
          <p className="mt-2 text-muted-foreground">To push each other forward: make tech events easy to find, bring people together in person and online, and give every member a place to be seen.</p>
        </div>
      </section>

      <section aria-labelledby="benefits" className="mx-auto w-full max-w-4xl">
        <h2 id="benefits" className="mb-2 text-2xl font-semibold tracking-tight">What you get when you join</h2>
        <p className="mb-6 text-muted-foreground">Made for: {AUDIENCE.join(", ")}.</p>
        <ul aria-label="Member benefits" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className={`${card} flex flex-col gap-2 p-5`}>
              <Icon aria-hidden="true" className="size-6 text-highlight" />
              <h3 className="text-lg font-semibold">{title}</h3>
              <p className="text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="portfolio" className="mx-auto grid w-full max-w-4xl items-center gap-8 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h2 id="portfolio" className="text-2xl font-semibold tracking-tight">Your profile is your portfolio</h2>
          <p className="text-muted-foreground">Every member gets a profile page. Use it as a living portfolio and a set of credentials: one link that shows who you are and what you have done in the community.</p>
          <ul className="flex flex-col gap-2 text-sm">
            {PROFILE_POINTS.map((point) => (
              <li key={point} className="flex gap-2"><Heart aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-highlight" /><span>{point}</span></li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">Private to members by default. You decide if it is public.</p>
        </div>
        <div aria-hidden="true" className={`${card} flex flex-col gap-4`}>
          <div className="flex items-center gap-4">
            <span className="flex size-14 items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-foreground">YN</span>
            <div>
              <p className="font-semibold">Your Name</p>
              <p className="text-sm text-muted-foreground">Frontend developer · Manila</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {["TypeScript", "React", "Open source"].map((t) => <span key={t} className="rounded-full border border-soft/30 px-2 py-1">{t}</span>)}
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-soft">
            {["GitHub", "LinkedIn", "Portfolio"].map((t) => <span key={t} className="rounded-md bg-background/60 px-2 py-1">{t}</span>)}
          </div>
          <p className="text-xs text-muted-foreground">Sample profile</p>
        </div>
      </section>

      <section aria-labelledby="coming-up">
        <h2 id="coming-up" className="mx-auto mb-4 w-full max-w-4xl text-2xl font-semibold tracking-tight">Upcoming in tech</h2>
        {events.length === 0 ? (
          <EmptyState title="No upcoming events yet">Join and share the first one.</EmptyState>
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

      <section aria-labelledby="gang" className={`${card} mx-auto flex w-full max-w-4xl flex-col items-start gap-3`}>
        <h2 id="gang" className="text-2xl font-semibold tracking-tight">The Paldo Gang</h2>
        <p className="max-w-xl text-muted-foreground">Meet the people behind the community. Guests can browse the members who made their profile public.</p>
        <Link href="/members" className={buttonVariants({ variant: "outline" })}>Meet the Paldo Gang</Link>
      </section>

      <section aria-labelledby="faq" className="mx-auto w-full max-w-4xl">
        <h2 id="faq" className="mb-4 text-2xl font-semibold tracking-tight">Questions</h2>
        <div className="flex flex-col gap-3">
          {FAQ.map(({ q, a }) => (
            <details key={q} className="rounded-xl border border-soft/25 bg-card px-5 py-3">
              <summary className="cursor-pointer font-medium">{q}</summary>
              <p className="mt-2 text-sm text-muted-foreground">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="join" className="mx-auto flex w-full max-w-4xl flex-col items-center gap-4 rounded-xl border border-soft/25 bg-card p-8 text-center">
        <h2 id="join" className="text-3xl font-bold tracking-tight">Ready to join the Paldo Gang?</h2>
        <p className="max-w-xl text-muted-foreground">Register in under a minute and start finding events, meeting people and building your profile.</p>
        <Link href="/sign-in" className={buttonVariants({ size: "lg" })}>Join the community</Link>
        <p className="text-sm text-muted-foreground">By joining you agree to our <Link href="/guidelines" className="underline">community guidelines</Link>.</p>
      </section>
    </div>
  );
}
