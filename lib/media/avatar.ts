import sharp from "sharp";

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const AVATAR_SIZES = { large: 512, small: 128 } as const;
const MAX_INPUT_PIXELS = 16_000_000; // ~4000x4000: plenty for a 512 px avatar; refuses decompression bombs before decoding
const MIN_SIDE = 64;

export type ImageType = "jpeg" | "png" | "webp";

/** Identifies the format from the file's own bytes. The browser-reported type is never trusted. */
export function sniffImageType(b: Uint8Array): ImageType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  return null;
}

export type AvatarResult =
  | { ok: true; large: Buffer; small: Buffer }
  | { ok: false; error: "too_large" | "empty" | "bad_type" | "too_small" | "unreadable" };

/**
 * Validates, center-crops to a square, and re-encodes to WebP at 512 and 128 px.
 * sharp drops all metadata (EXIF/GPS/ICC comments) unless asked to keep it, and the
 * orientation is applied first so photos aren't rotated by the loss of EXIF.
 */
export async function processAvatar(input: Buffer): Promise<AvatarResult> {
  if (input.length === 0) return { ok: false, error: "empty" };
  if (input.length > MAX_AVATAR_BYTES) return { ok: false, error: "too_large" };
  if (!sniffImageType(input)) return { ok: false, error: "bad_type" };

  try {
    // metadata() reads only the header. The full image is decoded once; the small size is
    // derived from the 512 px result, so a large input is never decoded twice.
    const meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < MIN_SIDE) {
      return { ok: false, error: "too_small" };
    }
    const large = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" })
      .rotate()
      .resize(AVATAR_SIZES.large, AVATAR_SIZES.large, { fit: "cover", position: "centre" })
      .webp({ quality: 82 })
      .toBuffer();
    const small = await sharp(large)
      .resize(AVATAR_SIZES.small, AVATAR_SIZES.small, { fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer();
    return { ok: true, large, small };
  } catch {
    return { ok: false, error: "unreadable" };
  }
}

export const AVATAR_BUCKET = "avatars";

/** Public URL of a stored avatar. `path` is `<userId>/<random>`; files are `<path>-512.webp` / `-128.webp`. */
export function avatarPublicUrl(path: string, size: keyof typeof AVATAR_SIZES): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return `${base}/storage/v1/object/public/${AVATAR_BUCKET}/${path}-${AVATAR_SIZES[size]}.webp`;
}
