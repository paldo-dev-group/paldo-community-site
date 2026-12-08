"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PaldoStar } from "@/components/site/paldo-star";

/**
 * Hero motion graphic: a slot machine that starts on [P][D][G], spins, and lands three
 * Paldo stars (the jackpot) with a burst of gold dust. GSAP is imported after hydration so it
 * stays out of the first bundle. The server renders the resting state (P D G), so there is no
 * layout shift. Under reduced motion nothing animates and the jackpot is shown as-is.
 */

type Sym = "P" | "D" | "G" | "STAR";
const LETTERS = ["P", "D", "G"] as const;

/** Per reel: [start letter, filler, STAR (A), filler, STAR (B), trailing cell for the overshoot]. */
function buildReel(i: number) {
  const n = 9 + i * 3;
  const filler = (offset: number): Sym[] => Array.from({ length: n }, (_, k) => LETTERS[(k + i + offset) % 3]);
  const cells: Sym[] = [LETTERS[i], ...filler(1), "STAR", ...filler(2), "STAR", "P"];
  return { cells, a: n + 1, b: 2 * n + 2, total: cells.length };
}
const REELS = [0, 1, 2].map(buildReel);

const BULBS = 16;
const DUST_COLORS = ["#FBBF24", "#FDE68A", "#A5B4FC", "#6366F1", "#F8FAFC"];

export function ReelCell({ sym }: { sym: string }) {
  return (
    <div className="aspect-[100/120] w-full">
      {sym === "STAR" ? (
        <PaldoStar className="size-full" />
      ) : (
        <svg viewBox="0 0 100 120" className="size-full font-logo text-brand" role="presentation" focusable="false">
          <text x="50" y="86" textAnchor="middle" fontSize="92" fill="currentColor" fontFamily="var(--font-logo), sans-serif">{sym}</text>
        </svg>
      )}
    </div>
  );
}

export type Tick = (t: number, dt: number) => void;

/** Gold and lavender dust: a short canvas burst driven by the GSAP ticker. */
export function burstDust(canvas: HTMLCanvasElement, ticker: { add: (fn: Tick) => void; remove: (fn: Tick) => void }) {
  const g = canvas.getContext("2d");
  if (!g) return () => {};
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const k = W / 420;
  const rand = (min: number, max: number) => min + Math.random() * (max - min);
  const parts = Array.from({ length: 90 }, (_, i) => {
    const soft = i % 4 === 0; // a few big, slow, faint motes read as dust rather than sparks
    const a = rand(-Math.PI * 0.9, -Math.PI * 0.1);
    const sp = soft ? rand(60, 220) : rand(220, 640);
    return {
      x: W / 2 + rand(-90, 90) * k, y: H * 0.5 + rand(-20, 30) * k,
      vx: Math.cos(a) * sp * k, vy: Math.sin(a) * sp * k,
      r: (soft ? rand(7, 16) : rand(1.5, 4)) * k, alpha: soft ? 0.22 : 1,
      g: soft ? 60 : 720, life: 0, max: soft ? rand(1.6, 2.6) : rand(0.9, 1.8),
      color: DUST_COLORS[Math.floor(Math.random() * DUST_COLORS.length)],
    };
  });
  const tick: Tick = (_t, dtMs) => {
    const dt = Math.min(dtMs, 50) / 1000;
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = "lighter";
    let alive = false;
    for (const p of parts) {
      p.life += dt;
      if (p.life >= p.max) continue;
      alive = true;
      p.vy += p.g * k * dt;
      p.vx *= Math.pow(0.35, dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      g.globalAlpha = p.alpha * (1 - p.life / p.max);
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
    }
    if (!alive) { ticker.remove(tick); g.clearRect(0, 0, W, H); }
  };
  ticker.add(tick);
  return () => { ticker.remove(tick); g.clearRect(0, 0, W, H); };
}

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";
function subscribeReduce(cb: () => void) {
  const mq = window.matchMedia(REDUCE_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

export function SlotMachine() {
  const root = useRef<HTMLDivElement>(null);
  const runRef = useRef<(() => void) | null>(null);
  const [playState, setStatus] = useState<"idle" | "spinning" | "won">("idle");
  // The server renders the resting state; a visitor who prefers reduced motion gets the jackpot as a still.
  const reduce = useSyncExternalStore(subscribeReduce, () => window.matchMedia(REDUCE_QUERY).matches, () => false);
  const status = reduce ? "won" : playState;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const strips = Array.from(el.querySelectorAll<HTMLElement>("[data-strip]"));
    const pct = (i: number, idx: number) => -(idx / REELS[i].total) * 100;

    if (reduce) {
      strips.forEach((s, i) => { s.style.transform = `translateY(${pct(i, REELS[i].a)}%)`; });
      return;
    }

    let cancelled = false;
    let stopDust = () => {};
    let cleanup = () => {};
    void import("gsap").then(({ gsap }) => {
      if (cancelled) return;
      const q = gsap.utils.selector(el);
      const bulbs = q("[data-bulb]");
      const ball = q("[data-ball]");
      const stick = q("[data-stick]");
      const banner = q("[data-banner]");
      const glow = q("[data-glow]");
      const body = q("[data-body]");
      const canvas = el.querySelector<HTMLCanvasElement>("canvas");
      let busy = false;
      let played = false;

      const ctx = gsap.context(() => {
        // Ambient layer: the marquee bulbs breathe while the machine waits.
        let attract: gsap.core.Tween | undefined = gsap.to(bulbs, { opacity: 0.85, duration: 0.9, ease: "sine.inOut", stagger: { each: 0.12, repeat: -1, yoyo: true } });
        gsap.to(glow, { opacity: 0.55, duration: 2.2, ease: "sine.inOut", repeat: -1, yoyo: true });

        const play = () => {
          if (busy) return;
          busy = true;
          setStatus("spinning");
          const first = !played;
          attract?.kill();
          gsap.set(bulbs, { clearProps: "opacity" });
          attract = gsap.to(bulbs, { opacity: 1, duration: 0.14, ease: "none", stagger: { each: 0.05, repeat: -1, yoyo: true } });
          gsap.set(banner, { clearProps: "scale" });

          const tl = gsap.timeline({
            onComplete: () => { busy = false; played = true; setStatus("won"); },
          });
          // Primary: pull the lever (anticipation, pull, springy release).
          tl.to(ball, { y: 42, duration: 0.2, ease: "power2.in" }, 0)
            .to(stick, { scaleY: 0.35, duration: 0.2, ease: "power2.in" }, 0)
            .to([ball, stick], { y: 0, scaleY: 1, duration: 0.6, ease: "back.out(2.6)" }, 0.2)
            .to(body, { y: 3, duration: 0.1, yoyo: true, repeat: 1, ease: "power1.out" }, 0.1);

          // Primary: the reels. Fast out of the gate, staggered stops, a small bounce on landing.
          const t0 = 0.45;
          let lastStop = 0;
          strips.forEach((s, i) => {
            const { a, b } = REELS[i];
            const from = first ? 0 : a;
            const to = first ? a : b;
            const dur = 1.7 + i * 0.55;
            const cell = s.children[to] as HTMLElement | undefined;
            tl.set(s, { yPercent: pct(i, from), filter: "blur(3px)" }, t0)
              .to(s, { yPercent: pct(i, to + 0.2), duration: dur, ease: "power3.out" }, t0)
              .to(s, { filter: "blur(0px)", duration: 0.7, ease: "power1.in" }, t0 + dur - 0.7)
              .to(s, { yPercent: pct(i, to), duration: 0.28, ease: "power2.inOut" }, t0 + dur);
            if (cell) tl.fromTo(cell, { scale: 1 }, { scale: 1.24, duration: 0.18, ease: "power2.out", yoyo: true, repeat: 1, transformOrigin: "50% 50%" }, t0 + dur + 0.1);
            if (!first) tl.set(s, { yPercent: pct(i, a) }, t0 + dur + 0.4); // seamless reset: B looks like A
            lastStop = t0 + dur + 0.28;
          });

          // Jackpot: the win lands a beat after the last reel stops.
          const win = lastStop + 0.12;
          tl.call(() => {
            attract?.kill();
            gsap.set(bulbs, { clearProps: "opacity" });
            gsap.to(bulbs, { scale: 1.35, duration: 0.16, ease: "power2.out", stagger: { each: 0.045, yoyo: true, repeat: 3 }, clearProps: "scale" });
            if (canvas) { stopDust(); stopDust = burstDust(canvas, gsap.ticker); }
          }, undefined, win)
            .fromTo(banner, { scale: 1 }, { scale: 1.12, duration: 0.22, ease: "back.out(3)", yoyo: true, repeat: 1 }, win)
            .fromTo(glow, { scale: 0.9 }, { scale: 1.25, duration: 0.5, ease: "power2.out", yoyo: true, repeat: 1 }, win)
            .fromTo(body, { rotation: -0.8 }, { rotation: 0.8, duration: 0.06, repeat: 7, yoyo: true, ease: "none" }, win)
            .set(body, { rotation: 0 }, win + 0.5);
          tl.duration(win + 0.8);
        };

        runRef.current = () => ctx.add(play);
        gsap.delayedCall(0.9, play);
      }, el);

      cleanup = () => { runRef.current = null; stopDust(); ctx.revert(); };
    });

    return () => { cancelled = true; cleanup(); };
  }, [reduce]);

  const spinning = status === "spinning";

  return (
    <div ref={root} data-status={status} className="group relative mx-auto w-full max-w-[420px] select-none pr-10 sm:pr-12">
      <p role="status" className="sr-only">{status === "won" ? "Jackpot! Three Paldo stars." : ""}</p>

      <div aria-hidden="true" className="relative">
        <div data-glow className="pointer-events-none absolute -inset-10 rounded-full bg-[radial-gradient(closest-side,rgba(251,191,36,0.45),rgba(99,102,241,0.25)_55%,transparent)] opacity-25" />

        <div data-body className="relative rounded-[28px] border border-soft/30 bg-gradient-to-b from-[#4F46E5] to-[#312E81] p-3 shadow-[0_24px_60px_-20px_rgba(79,70,229,0.8)]">
          <div className="flex justify-between px-2 pb-2">
            {Array.from({ length: BULBS / 2 }, (_, i) => <Bulb key={i} />)}
          </div>
          <div data-banner className="mx-auto mb-3 w-fit rounded-xl border border-highlight/50 bg-[#101225] px-6 py-1.5 font-logo text-2xl tracking-[0.3em] text-highlight/40 transition-[color,box-shadow,border-color] duration-300 group-data-[status=won]:border-highlight group-data-[status=won]:text-highlight group-data-[status=won]:shadow-[0_0_28px_rgba(251,191,36,0.7)]">
            PALDO
          </div>
          <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#0b0d1c] p-2 shadow-[inset_0_6px_18px_rgba(0,0,0,0.7)]">
            {REELS.map((reel, i) => (
              <div key={i} className="relative aspect-[100/120] overflow-hidden rounded-lg bg-gradient-to-b from-[#1b1e3b] via-[#232650] to-[#1b1e3b]">
                <div data-strip className="will-change-transform">
                  {reel.cells.map((sym, k) => <ReelCell key={k} sym={sym} />)}
                </div>
                <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(11,13,28,0.75),transparent_28%,transparent_72%,rgba(11,13,28,0.75))]" />
              </div>
            ))}
          </div>
          <div className="flex justify-between px-2 pt-2">
            {Array.from({ length: BULBS / 2 }, (_, i) => <Bulb key={i} />)}
          </div>
        </div>

        <canvas className="pointer-events-none absolute -inset-16 size-[calc(100%+8rem)]" />
      </div>

      {/* The lever is the only control: it replays the spin. Hidden under reduced motion. */}
      <button
        type="button"
        aria-label="Pull the lever to play again"
        aria-disabled={spinning}
        onClick={() => { if (!spinning) runRef.current?.(); }}
        className="absolute right-0 top-[28%] flex h-28 w-10 flex-col items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring motion-reduce:hidden sm:w-12"
      >
        <span data-ball aria-hidden="true" className="relative z-10 size-8 shrink-0 rounded-full bg-[radial-gradient(circle_at_30%_30%,#FEF3C7,#FBBF24_55%,#B45309)] shadow-[0_4px_10px_rgba(0,0,0,0.5)] sm:size-9" />
        <span data-stick aria-hidden="true" className="-mt-2 h-[72px] w-2 origin-bottom rounded-full bg-gradient-to-r from-[#A5B4FC] to-[#6366F1]" />
        <span aria-hidden="true" className="-mt-1 h-3 w-6 rounded-full bg-[#312E81]" />
      </button>
    </div>
  );
}

function Bulb() {
  return (
    <span
      data-bulb
      className="size-2.5 rounded-full bg-highlight opacity-40 shadow-[0_0_8px_rgba(251,191,36,0.9)] group-data-[status=won]:opacity-100 sm:size-3"
    />
  );
}
