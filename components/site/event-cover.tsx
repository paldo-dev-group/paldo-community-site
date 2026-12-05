import { coverView } from "@/lib/events/cover-view";
import type { EventRow } from "@/lib/events/service";

type Cover = Pick<EventRow, "title" | "url" | "coverPath" | "coverThumbPath" | "coverOrigin">;

/** The event's cover, or a neutral placeholder (never a broken image). `size` picks the thumb or the large file. */
export function EventCover({ event, size, className = "", decorative = false, fill = false, square = false }: { event: Cover; size: "thumb" | "large"; className?: string; decorative?: boolean; fill?: boolean; square?: boolean }) {
  const cover = coverView(event);
  // `fill` stretches to the parent's height (horizontal event card) instead of keeping the 1200/630 shape.
  // `square` is the small rounded picture on a list card (the wide cover is centre-cropped).
  const shape = square ? "aspect-square w-full" : fill ? "h-full min-h-32 w-full" : "aspect-[1200/630] w-full";
  const box = `${shape} overflow-hidden ${square ? "rounded-lg bg-muted" : fill ? "sm:rounded-l-[5px] bg-foreground" : "rounded-md bg-muted"} ${className}`;
  if (!cover) {
    return (
      <div aria-hidden="true" className={`${box} flex items-center justify-center ${square ? "text-3xl" : "text-4xl"} font-bold ${fill && !square ? "text-background/60" : "text-muted-foreground"}`}>
        {Array.from(event.title.trim())[0]?.toUpperCase() ?? "•"}
      </div>
    );
  }
  return (
    <div className={box}>
      {/* Already a small WebP at the right size: no need for the image optimizer. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={size === "thumb" ? cover.thumb : cover.large} alt={decorative ? "" : cover.alt} width={size === "thumb" ? 480 : 1200}
        height={size === "thumb" ? 252 : 630} loading={size === "thumb" ? "lazy" : "eager"} decoding="async" className="size-full object-cover"
      />
    </div>
  );
}
