"use client";

import { useId, useRef, type ReactNode } from "react";

/**
 * An icon button that opens a small modal dialog. The dialog's content (usually a server-action form) is rendered
 * on the server and passed in. The button has an accessible name (`label`) and a tooltip.
 */
export function ActionDialog({ label, icon, title, children }: { label: string; icon: ReactNode; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => ref.current?.showModal()}
        className="rounded p-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {icon}
      </button>
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-lg border border-soft/40 bg-popover p-6 text-foreground backdrop:bg-black/60"
      >
        <h2 id={titleId} className="text-xl font-semibold">{title}</h2>
        <div className="mt-3 flex flex-col gap-4">
          {children}
          <button type="button" onClick={() => ref.current?.close()} className="self-start text-sm underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring">
            Cancel
          </button>
        </div>
      </dialog>
    </>
  );
}
