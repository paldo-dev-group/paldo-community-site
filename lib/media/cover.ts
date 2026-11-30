import sharp from "sharp";
import { sniffImageType, type ImageType } from "@/lib/media/avatar";

export const COVER_BUCKET = "event-covers";
export const MAX_COVER_BYTES = 5 * 1024 * 1024;
export const COVER_SIZES = { large: { width: 1200, height: 630 }, thumb: { width: 480, height: 252 } } as const;
const MIN_SIDE = 200; // smaller images are logos or tracking pixels, not covers

// JPEG is decoded at reduced size ("shrink on load"); PNG and WebP are fully decoded, so they get a lower pixel ceiling.
const MAX_PIXELS: Record<ImageType, number> = { jpeg: 64_000_000, png: 16_000_000, webp: 16_000_000 };

export type CoverError = "too_large" | "empty" | "bad_type" | "too_small" | "unreadable";
export type CoverResult = { ok: true; large: Buffer; thumb: Buffer } | { ok: false; error: CoverError };

/**
 * Turns untrusted image bytes into a cover. The format is identified from the bytes themselves, the pixel count is
 * limited before decoding, orientation is applied, the picture is cropped to the cover shape, and it is re-encoded to
 * WebP (sharp drops all metadata unless asked to keep it). The original bytes are never stored.
 */
export async function processCover(input: Buffer): Promise<CoverResult> {
  if (input.length === 0) return { ok: false, error: "empty" };
  if (input.length > MAX_COVER_BYTES) return { ok: false, error: "too_large" };
  const type = sniffImageType(input);
  if (!type) return { ok: false, error: "bad_type" };

  try {
    const limitInputPixels = MAX_PIXELS[type];
    const meta = await sharp(input, { limitInputPixels }).metadata();
    if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < MIN_SIDE) {
      return { ok: false, error: "too_small" };
    }
    const large = await sharp(input, { limitInputPixels, failOn: "error" })
      .rotate()
      .resize(COVER_SIZES.large.width, COVER_SIZES.large.height, { fit: "cover", position: "centre" })
      .webp({ quality: 80 })
      .toBuffer();
    const thumb = await sharp(large)
      .resize(COVER_SIZES.thumb.width, COVER_SIZES.thumb.height, { fit: "cover" })
      .webp({ quality: 75 })
      .toBuffer();
    return { ok: true, large, thumb };
  } catch {
    return { ok: false, error: "unreadable" };
  }
}

/** Public address of a stored cover file (`path` is the `cover_path` or `cover_thumb_path` column). */
export function coverPublicUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${COVER_BUCKET}/${path}`;
}
