"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CalendarDays, IdCard, Megaphone, Share2, Users } from "lucide-react";
import { usePrefersReducedMotion } from "@/components/landing/motion";

const BENEFITS = [
  { icon: CalendarDays, title: "Every tech event in one place", text: "Meetups, workshops, conferences and hackathons, shared by people who actually go." },
  { icon: Users, title: "See who is going", text: "Say you're going and see which community members will be there, so you never walk in alone." },
  { icon: Megaphone, title: "Announced to the group", text: "Approved events are announced in the Paldo Events WhatsApp group for you." },
  { icon: Share2, title: "Share events you find", text: "Paste a link and we fill in the details. Help others discover what you discovered." },
  { icon: Camera, title: "Photo recaps", text: "Post photos and a recap after an event and keep the memories of the community." },
  { icon: IdCard, title: "A profile that works for you", text: "Show who you are, what you build and where to find you, in one page." },
];

const AUDIENCE = ["Students", "Career shifters", "Developers and engineers", "Designers and creators", "Founders", "Event organizers"];

/**
 * "What you get when you join": the benefits light up one by one as the page scrolls past them (the card
 * crossing the middle of the screen is the lit one). Under reduced motion all of them are lit.
 */
export function Benefits() {
  const reduce = usePrefersReducedMotion();
  const [active, setActive] = useState(-1);
  const items = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    if (reduce) return;
    const io = new IntersectionObserver(
      (entries) => { for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i)); },
      { rootMargin: "-45% 0px -45% 0px" }, // a thin band across the middle of the screen
    );
    items.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [reduce]);

  return (
    <section aria-labelledby="benefits" className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div className="flex flex-col gap-4 lg:sticky lg:top-28 lg:self-start">
        <h2 id="benefits" className="text-3xl font-bold tracking-tight md:text-4xl">What you get when you join</h2>
        <p className="max-w-md text-lg text-muted-foreground">Made for: {AUDIENCE.join(", ")}.</p>
        <p aria-hidden="true" className="mt-4 hidden items-baseline gap-2 font-logo lg:flex">
          <span className="text-6xl text-highlight">{String(Math.max(active, 0) + 1).padStart(2, "0")}</span>
          <span className="text-xl text-soft">/ {String(BENEFITS.length).padStart(2, "0")}</span>
        </p>
      </div>
      <ul aria-label="Member benefits" className="flex flex-col gap-5 md:gap-14">
        {BENEFITS.map(({ icon: Icon, title, text }, i) => {
          const lit = reduce || active === i;
          const idle = !reduce && active === -1; // before the first card is reached
          return (
            <li
              key={title}
              ref={(el) => { items.current[i] = el; }}
              data-i={i}
              data-lit={lit}
              className={`flex items-center gap-5 rounded-2xl border bg-card p-6 transition-all duration-500 motion-reduce:transition-none md:min-h-40 md:p-8 ${
                lit ? "scale-100 border-highlight/70 opacity-100 shadow-[0_0_44px_-12px_rgba(251,191,36,0.5)]" : `scale-[0.98] border-soft/20 ${idle ? "opacity-75" : "opacity-40"}`
              }`}
            >
              <span className={`flex size-14 shrink-0 items-center justify-center rounded-xl transition-colors duration-500 ${lit ? "bg-highlight text-[#101225]" : "bg-primary/20 text-highlight"}`}>
                <Icon aria-hidden="true" className="size-7" />
              </span>
              <div>
                <h3 className="text-xl font-semibold">{title}</h3>
                <p className="mt-1 text-muted-foreground">{text}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
