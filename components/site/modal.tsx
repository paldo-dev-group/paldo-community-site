"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Small centered modal for server-rendered content (native <dialog>: focus trap, Escape, inert background).
 * Closing replaces the URL with `closeHref` (drops the ?share=... style parameter that opened it).
 */
export function Modal({ title, closeHref, children }: { title: string; closeHref: string; children: ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = () => { ref.current?.close(); router.replace(closeHref); };

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); close(); }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-soft/40 bg-popover p-6 text-foreground backdrop:bg-black/60"
    >
      <h2 id={titleId} className="text-xl font-semibold">{title}</h2>
      <div className="mt-3 flex flex-col gap-4">{children}</div>
    </dialog>
  );
}
