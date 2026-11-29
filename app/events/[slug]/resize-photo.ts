"use client";

// Shrinks a photo in the browser before upload so every request stays well under the ~4.5 MB body
// limit of serverless hosts (Vercel). This is a convenience, not a security control: the server still
// checks the file signature, pixel limits and size, and re-encodes everything itself.

export const UPLOAD_TARGET_BYTES = 4_000_000;
const MAX_EDGE = 2048;
const STEPS: { edge: number; quality: number }[] = [
  { edge: 2048, quality: 0.85 },
  { edge: 2048, quality: 0.7 },
  { edge: 1600, quality: 0.7 },
  { edge: 1280, quality: 0.6 },
];

export type Prepared = { ok: true; file: File } | { ok: false; error: string };

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  // WebP when the browser can encode it (smaller); some browsers silently return PNG, so check the type.
  return new Promise((resolve) => {
    canvas.toBlob((webp) => {
      if (webp && webp.type === "image/webp") return resolve(webp);
      canvas.toBlob((jpeg) => resolve(jpeg && jpeg.type === "image/jpeg" ? jpeg : null), "image/jpeg", quality);
    }, "image/webp", quality);
  });
}

/** Returns a file of at most ~4 MB (orientation applied, metadata dropped), or the original if it is already small and can't be decoded. */
export async function prepareForUpload(file: File): Promise<Prepared> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // The browser can't decode it (or it isn't an image). Small files still go to the server, which decides.
    return file.size <= UPLOAD_TARGET_BYTES
      ? { ok: true, file }
      : { ok: false, error: "We couldn't read that photo to shrink it. Try a JPEG, PNG or WebP." };
  }

  try {
    for (const step of STEPS) {
      const scale = Math.min(1, Math.min(step.edge, MAX_EDGE) / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await encode(canvas, step.quality);
      if (!blob) break;
      if (blob.size <= UPLOAD_TARGET_BYTES) {
        const ext = blob.type === "image/webp" ? "webp" : "jpg";
        return { ok: true, file: new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.${ext}`, { type: blob.type }) };
      }
    }
    return { ok: false, error: "That photo is still too large after shrinking. Try a smaller one." };
  } finally {
    bitmap.close();
  }
}
