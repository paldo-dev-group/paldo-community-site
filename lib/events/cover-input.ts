import { MAX_COVER_BYTES, processCover, type CoverError } from "@/lib/media/cover";
import type { CoverFiles, CoverOrigin } from "./cover";

const MESSAGES: Record<Exclude<CoverError, "empty">, string> = {
  too_large: "That image is too large (5 MB at most).",
  bad_type: "Use a JPEG, PNG or WebP image.",
  too_small: "That image is too small (at least 200 pixels wide and tall).",
  unreadable: "We couldn't read that image.",
};

export type CoverInput =
  | { ok: true; remove: boolean; cover?: { files: CoverFiles; origin: CoverOrigin } }
  | { ok: false; message: string };

/**
 * Reads the cover out of a submitted share or edit form. The browser's claims (file name, type) are ignored: the
 * bytes are identified, checked and re-encoded by `processCover`. `coverOrigin` only says whether the member took the
 * cover from the page or uploaded it, and anything other than "link" counts as an upload.
 */
export async function readCoverInput(fd: FormData): Promise<CoverInput> {
  const remove = fd.get("removeCover") === "on";
  const field = fd.get("cover");
  if (!(field instanceof File) || field.size === 0) return { ok: true, remove };

  if (field.size > MAX_COVER_BYTES) return { ok: false, message: MESSAGES.too_large };
  const processed = await processCover(Buffer.from(await field.arrayBuffer()));
  if (!processed.ok) return { ok: false, message: processed.error === "empty" ? MESSAGES.unreadable : MESSAGES[processed.error] };
  const origin: CoverOrigin = fd.get("coverOrigin") === "link" ? "link" : "upload";
  return { ok: true, remove: false, cover: { files: { large: processed.large, thumb: processed.thumb }, origin } };
}
