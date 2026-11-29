"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { reportAction } from "./recap-actions";

type Photo = { id: string; width: number; height: number; altText: string | null };

const REASONS: [string, string][] = [
  ["i_am_in_this_photo", "I'm in this photo and want it removed"],
  ["inappropriate", "Inappropriate"],
  ["spam", "Spam"],
  ["other", "Something else"],
];

/** Thumbnails open a lightbox (a native <dialog>: focus is trapped and Escape closes it). Photos load through /api/recap-photos, which re-checks access every time. */
export function PhotoGrid({ photos, slug, canReport, ownPost }: { photos: Photo[]; slug: string; canReport: boolean; ownPost: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<Photo | null>(null);
  const show = (p: Photo) => { setOpen(p); dialog.current?.showModal(); };
  const close = () => { dialog.current?.close(); setOpen(null); };

  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button type="button" onClick={() => show(p)} className="block w-full overflow-hidden rounded-md border focus-visible:outline-2 focus-visible:outline-offset-2" aria-label={`Open photo ${i + 1} of ${photos.length}${p.altText ? `: ${p.altText}` : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- served through an access-checked redirect to a private bucket */}
              <img src={`/api/recap-photos/${p.id}`} alt={p.altText ?? ""} width={p.width} height={p.height} loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full object-cover" />
            </button>
          </li>
        ))}
      </ul>

      <dialog ref={dialog} onClose={() => setOpen(null)} aria-label="Photo" className="m-auto max-h-[95vh] w-[min(95vw,1100px)] rounded-lg border bg-background p-3 backdrop:bg-black/70">
        {open && (
          <div className="flex flex-col gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- access-checked redirect to a private bucket */}
            <img src={`/api/recap-photos/${open.id}?size=large`} alt={open.altText ?? ""} referrerPolicy="no-referrer" className="max-h-[70vh] w-full rounded object-contain" />
            {open.altText && <p className="text-sm text-muted-foreground">{open.altText}</p>}
            <div className="flex flex-wrap items-start justify-between gap-3">
              {canReport && !ownPost ? (
                <details className="text-sm">
                  <summary className="cursor-pointer underline">Report this photo</summary>
                  <form action={reportAction} className="mt-2 flex flex-col gap-2">
                    <input type="hidden" name="slug" value={slug} />
                    <input type="hidden" name="entityType" value="recap_photo" />
                    <input type="hidden" name="entityId" value={open.id} />
                    <label className="flex flex-col gap-1">
                      <span>Reason</span>
                      <select name="reason" defaultValue="i_am_in_this_photo" className="h-8 rounded-lg border bg-background px-2">
                        {REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span>Details (optional)</span>
                      <textarea name="details" maxLength={500} className="rounded-lg border bg-background p-2" />
                    </label>
                    <Button type="submit" size="sm" className="self-start">Send report</Button>
                  </form>
                </details>
              ) : <span />}
              <Button type="button" variant="outline" size="sm" onClick={close}>Close</Button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
