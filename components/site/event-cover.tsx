import { coverView } from "@/lib/events/cover-view";
import type { EventRow } from "@/lib/events/service";

type Cover = Pick<EventRow, "title" | "url" | "coverPath" | "coverThumbPath" | "coverOrigin">;

/** The event's cover, or a neutral placeholder (never a broken image). `size` picks the thumb or the large file. */
export function EventCover({ event, size, className = "", decorative = false }: { event: Cover; size: "thumb" | "large"; className?: string; decorative?: boolean }) {
  const cover = coverView(event);
  const box = `aspect-[1200/630] w-full overflow-hidden rounded-md bg-muted ${className}`;
  if (!cover) {
    return (
      <div aria-hidden="true" className={`${box} flex items-center justify-center text-4xl font-bold text-muted-foreground`}>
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
