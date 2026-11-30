import { coverPublicUrl } from "@/lib/media/cover";
import { hostnameOf } from "./present";

export type CoverView = {
  large: string;
  thumb: string;
  alt: string;
  /** Set when the image was taken from the event's own page: shown as a credit that links back to it. */
  credit: { hostname: string; href: string } | null;
};

type CoverColumns = {
  title: string;
  url: string;
  coverPath: string | null;
  coverThumbPath: string | null;
  coverOrigin: string | null;
};

/** What the pages show for an event's cover, or null when it has none (callers then show the placeholder). */
export function coverView(e: CoverColumns): CoverView | null {
  if (!e.coverPath || !e.coverThumbPath) return null;
  return {
    large: coverPublicUrl(e.coverPath),
    thumb: coverPublicUrl(e.coverThumbPath),
    alt: `Cover image for ${e.title}`,
    credit: e.coverOrigin === "link" ? { hostname: hostnameOf(e.url), href: e.url } : null,
  };
}
