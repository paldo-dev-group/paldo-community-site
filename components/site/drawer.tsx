"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, type ReactNode } from "react";

/** Matches the slide-out in globals.css (200 ms), plus slack, in case animationend never fires. */
const CLOSE_FALLBACK_MS = 320;

/**
 * Right-side drawer for intercepted routes. A native modal <dialog> gives focus trapping, Escape and an inert
 * background. Closing goes back in history, which also restores the page underneath.
 * It slides in on open; X, Escape and a backdrop click slide it out first (not with reduced motion).
 * The browser's Back button closes it at once: the route is already gone by then.
 */
export function Drawer({ title, children }: { title: string; children: ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const closing = useRef(false);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    const d = ref.current;
    // Native close() hands focus back to what opened the drawer (the card link). Then restore the URL.
    const finish = () => { d?.close(); router.back(); };
    if (!d || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return finish();
    let done = false;
    const once = () => { if (!done) { done = true; finish(); } };
    d.addEventListener("animationend", (e) => { if (e.target === d && e.animationName === "drawer-out") once(); });
    window.setTimeout(once, CLOSE_FALLBACK_MS);
    d.dataset.closing = "";
  };

  useEffect(() => {
    // Only event cards should open the drawer. A soft navigation from a full event page to an event URL
    // (its own server-action redirects, ?msg notices) is intercepted too: load the full page instead.
    if (document.querySelector("[data-event-page]")) {
      window.location.replace(window.location.href);
      return;
    }
    // Next may keep this instance alive (hidden) and show it again for the same event: reset the close guard.
    closing.current = false;
    const d = ref.current;
    if (d) delete d.dataset.closing;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === ref.current) close(); }}
      className="drawer fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-full overflow-y-auto border-l border-soft/30 bg-popover p-0 text-foreground backdrop:bg-black/60 md:w-[597px]"
    >
      {/* min-h-full: clicks on empty panel space hit this wrapper, so only the backdrop closes the drawer. */}
      <div className="min-h-full">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-t-4 border-brand bg-popover px-5 py-4">
        <h2 id={titleId} className="text-xl font-semibold">{title}</h2>
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="rounded-md p-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X aria-hidden="true" className="size-6" />
        </button>
      </div>
      <div className="px-5 pb-8">{children}</div>
      </div>
    </dialog>
  );
}
