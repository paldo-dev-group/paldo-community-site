"use client";

import { useRef } from "react";
import { ReelCell } from "@/components/site/slot-machine";
import { useInView, usePrefersReducedMotion } from "@/components/landing/motion";

const LETTERS = ["P", "D", "G"];

/** A small slot-machine window: letters scroll by and settle on the Paldo star once the row is in view. */
function MiniReels({ count, shown, large = false }: { count: number; shown: boolean; large?: boolean }) {
  const reduce = usePrefersReducedMotion();
  const on = shown || reduce;
  return (
    <div className="relative mx-auto w-full max-w-md">
      <div
        className="pointer-events-none absolute -inset-8 rounded-full bg-[radial-gradient(closest-side,rgba(251,191,36,0.4),rgba(99,102,241,0.22)_55%,transparent)] transition-opacity duration-1000 motion-reduce:transition-none"
        style={{ opacity: on ? 1 : 0, transitionDelay: reduce ? "0s" : `${1.8 + count * 0.4}s` }}
      />
      <div className="relative rounded-3xl border border-soft/30 bg-gradient-to-b from-[#4F46E5] to-[#312E81] p-3 shadow-[0_24px_60px_-24px_rgba(79,70,229,0.8)]">
        <div className={`mx-auto grid gap-2 rounded-2xl bg-[#0b0d1c] p-2 shadow-[inset_0_6px_18px_rgba(0,0,0,0.7)] ${large ? "w-48 sm:w-56" : "w-full"}`} style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
          {Array.from({ length: count }, (_, i) => {
            const n = 7 + i * 2;
            const cells = [...Array.from({ length: n }, (_, k) => LETTERS[(k + i) % 3]), "STAR"];
            return (
              <div key={i} className="relative aspect-[100/120] overflow-hidden rounded-lg bg-gradient-to-b from-[#1b1e3b] via-[#232650] to-[#1b1e3b]">
                <div
                  className="will-change-transform"
                  style={{
                    transform: on ? `translateY(${(-(n / cells.length) * 100).toFixed(3)}%)` : "translateY(0)",
                    transition: reduce ? "none" : `transform ${1.6 + i * 0.4}s cubic-bezier(0.16, 1, 0.3, 1) 0.2s`,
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
    </div>
  );
}

type RowProps = { eyebrow: string; title: string; text: string; points: string[]; count: number; large?: boolean; reverse?: boolean };

function Row({ eyebrow, title, text, points, count, large, reverse }: RowProps) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useInView(ref, 0.45);
  return (
    <div className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
      <div className="flex flex-col gap-4">
        <p className="text-sm font-semibold tracking-[0.25em] text-soft">{eyebrow}</p>
        <h3 className="text-3xl font-bold tracking-tight text-highlight md:text-4xl">{title}</h3>
        <p className="max-w-xl text-lg text-muted-foreground">{text}</p>
        <ul className="mt-1 flex flex-wrap gap-2">
          {points.map((p) => <li key={p} className="rounded-full border border-soft/30 px-3 py-1 text-sm">{p}</li>)}
        </ul>
      </div>
      <div ref={ref} aria-hidden="true" className={reverse ? "md:order-first" : ""}>
        <MiniReels count={count} shown={shown} large={large} />
      </div>
    </div>
  );
}

/** Vision and Mission as two full-width rows, each paired with a slot-machine visual that ties back to the hero. */
export function Purpose() {
  return (
    <section aria-labelledby="purpose" className="flex flex-col gap-20 md:gap-28">
      <h2 id="purpose" className="sr-only">Our vision and mission</h2>
      <Row
        eyebrow="01 · VISION"
        title="Our vision"
        text="A Filipino tech community where everyone, from first-timer to veteran, can reach their goals in life, and where no one has to grow alone."
        points={["No one grows alone", "Goals in life", "First-timer to veteran"]}
        count={1}
        large
      />
      <Row
        reverse
        eyebrow="02 · MISSION"
        title="Our mission"
        text="To push each other forward: make tech events easy to find, bring people together in person and online, and give every member a place to be seen."
        points={["Easy-to-find events", "Together, online and in person", "A place to be seen"]}
        count={3}
      />
    </section>
  );
}
