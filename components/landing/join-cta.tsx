"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PaldoStar } from "@/components/site/paldo-star";
import { ReelCell, burstDust } from "@/components/site/slot-machine";
import { buttonVariants } from "@/components/ui/button";
import { useInView, usePrefersReducedMotion } from "@/components/landing/motion";

const WORD = ["J", "O", "I", "N"];
const FILL = ["P", "D", "G", "J", "O", "I", "N"];
const SPIN = (i: number) => 1.5 + i * 0.45; // seconds; reels stop one after another
const LAND_MS = (0.2 + SPIN(WORD.length - 1)) * 1000 + 150;

/**
 * Final call to action. When it scrolls into view, four reels spin and land on J-O-I-N, then three
 * Paldo stars pop and a burst of dust flies around the button. Under reduced motion it shows the landed state.
 */
export function JoinCta() {
  const reduce = usePrefersReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = useInView(box, 0.5);
  const [landed, setLanded] = useState(false);
  const on = shown || reduce;
  const done = landed || reduce;

  useEffect(() => {
    if (!shown || reduce) return;
    const t = setTimeout(() => setLanded(true), LAND_MS);
    return () => clearTimeout(t);
  }, [shown, reduce]);

  useEffect(() => {
    if (!landed || reduce) return;
    let off = false;
    let stop = () => {};
    void import("gsap").then(({ gsap }) => {
      const c = canvas.current;
      if (!off && c) stop = burstDust(c, gsap.ticker);
    });
    return () => { off = true; stop(); };
  }, [landed, reduce]);

  return (
    <section
      aria-labelledby="join"
      className="relative overflow-hidden rounded-3xl border border-soft/25 bg-card bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.28),transparent_60%)] px-6 py-14 text-center md:py-20"
    >
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
      <div className="relative mx-auto flex max-w-3xl flex-col items-center gap-6">
        <div aria-hidden="true" className="flex h-10 gap-3">
          {[0, 1, 2].map((i) => (
            <PaldoStar
              key={i}
              className={`size-10 transition-all duration-500 ease-out motion-reduce:transition-none ${done ? "scale-100 rotate-0 opacity-100" : "scale-0 -rotate-45 opacity-0"}`}
            />
          ))}
        </div>
        <h2 id="join" className="text-3xl font-bold tracking-tight md:text-5xl">Ready to join the Paldo Gang?</h2>

        <div ref={box} aria-hidden="true" className="rounded-2xl border border-soft/30 bg-gradient-to-b from-[#4F46E5] to-[#312E81] p-2 shadow-[0_20px_50px_-20px_rgba(79,70,229,0.8)] sm:p-3">
          <div className="flex gap-1.5 rounded-xl bg-[#0b0d1c] p-1.5 shadow-[inset_0_6px_18px_rgba(0,0,0,0.7)] sm:gap-2 sm:p-2">
            {WORD.map((letter, i) => {
              const n = 8 + i * 2;
              const cells = [...Array.from({ length: n }, (_, k) => FILL[(k + i * 2) % FILL.length]), letter];
              return (
                <div
                  key={letter}
                  className={`relative aspect-[100/120] w-[60px] overflow-hidden rounded-md bg-gradient-to-b from-[#1b1e3b] via-[#232650] to-[#1b1e3b] ring-2 transition-shadow duration-500 sm:w-20 md:w-24 ${done ? "ring-highlight/80" : "ring-transparent"}`}
                >
                  <div
                    className="will-change-transform"
                    style={{
                      transform: on ? `translateY(${(-(n / cells.length) * 100).toFixed(3)}%)` : "translateY(0)",
                      transition: reduce ? "none" : `transform ${SPIN(i)}s cubic-bezier(0.16, 1, 0.3, 1) 0.2s`,
                    }}
                  >
                    {cells.map((sym, k) => <ReelCell key={k} sym={sym} />)}
                  </div>
                  <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(11,13,28,0.75),transparent_28%,transparent_72%,rgba(11,13,28,0.75))]" />
                </div>
              );
            })}
          </div>
        </div>
        <p className="sr-only">J, O, I, N</p>

        <p className="max-w-xl text-lg text-muted-foreground">Register in under a minute and start finding events, meeting people and building your profile.</p>
        <Link
          href="/sign-in"
          className={`${buttonVariants({ size: "lg" })} transition-shadow duration-700 ${done ? "shadow-[0_0_44px_rgba(251,191,36,0.55)]" : ""}`}
        >
          Join the community
        </Link>
        <p className="text-sm text-muted-foreground">By joining you agree to our <Link href="/guidelines" className="underline">community guidelines</Link>.</p>
      </div>
    </section>
  );
}
