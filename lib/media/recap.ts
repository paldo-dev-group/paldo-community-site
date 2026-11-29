import sharp from "sharp";
import { sniffImageType, type ImageType } from "@/lib/media/avatar";

export const RECAP_BUCKET = "recaps";
export const MAX_RECAP_BYTES = 10 * 1024 * 1024;
export const RECAP_SIZES = { large: 2048, thumb: 480 } as const;
export const MAX_PHOTOS_PER_POST = 10;
export const MAX_PHOTOS_PER_MEMBER_PER_EVENT = 30;
const MIN_SIDE = 64;

// JPEG is decoded at reduced size ("shrink on load"), so large phone photos stay cheap.
// PNG and WebP are fully decoded, so they get a much lower pixel ceiling.
const MAX_PIXELS: Record<ImageType, number> = { jpeg: 64_000_000, png: 16_000_000, webp: 16_000_000 };

export type RecapPhotoError = "too_large" | "empty" | "bad_type" | "too_small" | "unreadable";
export type RecapPhotoResult =
  | { ok: true; large: Buffer; thumb: Buffer; width: number; height: number }
  | { ok: false; error: RecapPhotoError };

/**
 * Validates by file signature, applies orientation, resizes to fit 2048 px (never enlarging),
 * and re-encodes to WebP. sharp drops all metadata (EXIF/GPS/ICC) unless asked to keep it.
 * The original bytes are never stored.
 */
export async function processRecapPhoto(input: Buffer): Promise<RecapPhotoResult> {
  if (input.length === 0) return { ok: false, error: "empty" };
  if (input.length > MAX_RECAP_BYTES) return { ok: false, error: "too_large" };
  const type = sniffImageType(input);
  if (!type) return { ok: false, error: "bad_type" };

  try {
    const limitInputPixels = MAX_PIXELS[type];
    const meta = await sharp(input, { limitInputPixels }).metadata();
    if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < MIN_SIDE) {
      return { ok: false, error: "too_small" };
    }
    const { data: large, info } = await sharp(input, { limitInputPixels, failOn: "error" })
      .rotate()
      .resize(RECAP_SIZES.large, RECAP_SIZES.large, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await sharp(large)
      .resize(RECAP_SIZES.thumb, RECAP_SIZES.thumb, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();
    return { ok: true, large, thumb, width: info.width, height: info.height };
  } catch {
    return { ok: false, error: "unreadable" };
  }
}
