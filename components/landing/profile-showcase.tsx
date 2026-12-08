import { Award, BadgeCheck, CalendarCheck, Camera, Check, MapPin, Mic, Share2, Sparkles, Users } from "lucide-react";
import { SocialIcon } from "@/components/site/social-icon";

const POINTS = [
  "Your photo, role and a short headline",
  "Skills and what you are working on",
  "Links to GitHub, LinkedIn, your portfolio and other platforms",
  "Credentials: talks, meetups you organized, mentoring",
  "Events you shared and attended, and your recaps",
];

const SKILLS = ["TypeScript", "React", "Next.js", "Accessibility", "Open source"];

const LINKS = [
  { platform: "github", host: "github.com/maria-codes" },
  { platform: "linkedin", host: "linkedin.com/in/mariasantos" },
  { platform: "x", host: "x.com/maria_codes" },
  { platform: "website", host: "maria.dev" },
] as const;

const STATS = [
  { icon: Share2, label: "Shared", value: 12 },
  { icon: CalendarCheck, label: "Going", value: 28 },
  { icon: Camera, label: "Recaps", value: 9 },
];

const CREDENTIALS = [
  { icon: Mic, label: "Conference speaker" },
  { icon: Users, label: "Meetup organizer" },
  { icon: Award, label: "Community mentor" },
];

const ACTIVITY = [
  { icon: CalendarCheck, text: "Going to a Next.js meetup", when: "Dec 12" },
  { icon: Camera, text: "Posted a recap with 14 photos", when: "Nov 30" },
  { icon: Share2, text: "Shared a hackathon", when: "Nov 22" },
];

/** "Your profile is your portfolio": the pitch plus a near-real sample profile (made-up data, clearly labelled). */
export function ProfileShowcase() {
  return (
    <section aria-labelledby="portfolio" className="grid items-center gap-12 lg:grid-cols-[5fr_7fr] lg:gap-16">
      <div className="flex flex-col gap-4">
        <h2 id="portfolio" className="text-3xl font-bold tracking-tight md:text-4xl">Your profile is your portfolio</h2>
        <p className="max-w-xl text-lg text-muted-foreground">Every member gets a profile page. Use it as a living portfolio and a set of credentials: one link that shows who you are and what you have done in the community.</p>
        <ul className="flex flex-col gap-2.5">
          {POINTS.map((point) => (
            <li key={point} className="flex gap-3">
              <span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-highlight text-[#101225]"><Check className="size-3.5" strokeWidth={3} /></span>
              <span>{point}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">Private to members by default. You decide if it is public.</p>
      </div>

      <div aria-hidden="true" className="relative mx-auto w-full max-w-2xl">
        <div className="pointer-events-none absolute -inset-6 rounded-[2rem] bg-[radial-gradient(closest-side,rgba(99,102,241,0.35),transparent)]" />
        <div className="relative overflow-hidden rounded-3xl border border-soft/30 bg-card shadow-[0_30px_80px_-30px_rgba(79,70,229,0.8)]">
          <div className="relative h-28 bg-gradient-to-r from-[#4F46E5] via-[#6366F1] to-[#A5B4FC] md:h-36">
            <div className="absolute inset-0 opacity-30 [background-image:radial-gradient(rgba(255,255,255,0.9)_1px,transparent_1px)] [background-size:18px_18px]" />
            <span className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-[#101225]/70 px-3 py-1 text-xs backdrop-blur"><Sparkles className="size-3.5 text-highlight" />Sample profile · made-up data</span>
          </div>

          <div className="flex flex-col gap-5 px-5 pb-6 md:px-8">
            <div className="-mt-12 flex items-end justify-between gap-4">
              <span className="relative z-10 flex size-24 items-center justify-center rounded-full bg-gradient-to-br from-[#6366F1] to-[#FBBF24] text-3xl font-bold text-white ring-4 ring-card">MS</span>
              <span className="mb-1 flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">
                <span className="size-2 rounded-full bg-emerald-400" />Open to opportunities
              </span>
            </div>

            <div>
              <p className="flex flex-wrap items-center gap-2 text-2xl font-bold">
                Maria Santos
                <span className="flex items-center gap-1 rounded-full bg-highlight/15 px-2.5 py-0.5 text-xs font-semibold text-highlight"><BadgeCheck className="size-3.5" />Member</span>
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground"><span>@maria-codes</span><span>·</span><MapPin className="size-3.5" /><span>Cebu City, PH</span></p>
              <p className="mt-2 font-medium">Frontend developer building fast, accessible web apps</p>
              <p className="mt-1 text-sm text-muted-foreground">I turn designs into interfaces people enjoy using. I help organize a local Next.js meetup and I am always up for a hackathon.</p>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              {SKILLS.map((t) => <span key={t} className="rounded-full border border-soft/30 px-2.5 py-1">{t}</span>)}
            </div>

            <div className="grid grid-cols-3 divide-x divide-soft/20 rounded-xl border border-soft/20 bg-background/40 py-3 text-center">
              {STATS.map(({ icon: Icon, label, value }) => (
                <div key={label} className="flex flex-col items-center gap-0.5">
                  <Icon className="size-4 text-highlight" />
                  <span className="text-xl font-bold">{value}</span>
                  <span className="text-xs text-muted-foreground">{label}</span>
                </div>
              ))}
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {LINKS.map(({ platform, host }) => (
                <span key={platform} className="flex items-center gap-2 rounded-lg border border-soft/20 bg-background/40 px-3 py-2 text-sm">
                  <SocialIcon platform={platform} className="size-4 shrink-0 text-soft" />
                  <span className="truncate">{host}</span>
                </span>
              ))}
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold tracking-widest text-soft">CREDENTIALS</p>
              <div className="flex flex-wrap gap-2">
                {CREDENTIALS.map(({ icon: Icon, label }) => (
                  <span key={label} className="flex items-center gap-1.5 rounded-lg bg-highlight/10 px-3 py-1.5 text-sm text-highlight"><Icon className="size-4" />{label}</span>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold tracking-widest text-soft">RECENT ACTIVITY</p>
              <ul className="flex flex-col gap-2">
                {ACTIVITY.map(({ icon: Icon, text, when }) => (
                  <li key={text} className="flex items-center gap-3 text-sm">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/20 text-highlight"><Icon className="size-4" /></span>
                    <span className="flex-1">{text}</span>
                    <span className="text-xs text-muted-foreground">{when}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
