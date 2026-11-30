import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { COVER_BUCKET, COVER_SIZES, MAX_COVER_BYTES, processCover } from "@/lib/media/cover";

const solid = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 30, g: 120, b: 200 } } });
const dims = async (b: Buffer) => {
  const m = await sharp(b).metadata();
  return [m.format, m.width, m.height];
};

describe("processCover", () => {
  it("produces a 1200x630 cover and a 480x252 thumbnail, both WebP, from a larger photo", async () => {
    const r = await processCover(await solid(3000, 2000).jpeg().toBuffer());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(await dims(r.large)).toEqual(["webp", COVER_SIZES.large.width, COVER_SIZES.large.height]);
    expect(await dims(r.thumb)).toEqual(["webp", COVER_SIZES.thumb.width, COVER_SIZES.thumb.height]);
    expect([COVER_SIZES.large.width, COVER_SIZES.large.height, COVER_SIZES.thumb.width, COVER_SIZES.thumb.height]).toEqual([1200, 630, 480, 252]);
    expect(r.large.length).toBeLessThan(300 * 1024);
  });

  it.each([
    ["a portrait image", 800, 1400],
    ["a small landscape image", 600, 300],
    ["a square image", 500, 500],
  ])("always returns the same cover size for %s", async (_name, w, h) => {
    const r = await processCover(await solid(w, h).png().toBuffer());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(await dims(r.large)).toEqual(["webp", 1200, 630]);
  });

  it("accepts WebP input", async () => {
    expect((await processCover(await solid(1000, 600).webp().toBuffer())).ok).toBe(true);
  });

  it("applies EXIF orientation, then strips all metadata including GPS", async () => {
    const tagged = await solid(900, 400).jpeg()
      .withExif({ IFD0: { Copyright: "photographer-secret" }, IFD3: { GPSLatitudeRef: "N" } })
      .withMetadata({ orientation: 6 }).toBuffer();
    expect((await sharp(tagged).metadata()).exif).toBeDefined(); // the input really has EXIF
    const r = await processCover(tagged);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const out of [r.large, r.thumb]) {
      const m = await sharp(out).metadata();
      expect(m.exif).toBeUndefined();
      expect(m.orientation).toBeUndefined();
      expect(out.includes(Buffer.from("photographer-secret"))).toBe(false);
    }
  });

  it("rejects anything that is not JPEG, PNG or WebP by its own bytes", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500"><script>alert(1)</script></svg>');
    expect(await processCover(svg)).toEqual({ ok: false, error: "bad_type" });
    expect(await processCover(Buffer.from("GIF89a....."))).toEqual({ ok: false, error: "bad_type" });
    expect(await processCover(Buffer.from("<html>not an image</html>"))).toEqual({ ok: false, error: "bad_type" });
  });

  it("rejects empty, oversized, tiny, and truncated input", async () => {
    expect(await processCover(Buffer.alloc(0))).toEqual({ ok: false, error: "empty" });
    expect(await processCover(Buffer.alloc(MAX_COVER_BYTES + 1, 0xff))).toEqual({ ok: false, error: "too_large" });
    expect(await processCover(await solid(150, 400).png().toBuffer())).toEqual({ ok: false, error: "too_small" });
    expect(await processCover(await solid(100, 100).jpeg().toBuffer())).toEqual({ ok: false, error: "too_small" });
    const truncated = (await solid(900, 500).png().toBuffer()).subarray(0, 60);
    expect((await processCover(truncated)).ok).toBe(false);
  });

  it("refuses a PNG over the pixel limit (decompression bomb)", async () => {
    const bomb = await solid(5000, 4000).png({ compressionLevel: 9 }).toBuffer(); // 20 MP, tiny on disk
    expect(bomb.length).toBeLessThan(MAX_COVER_BYTES);
    expect(await processCover(bomb)).toEqual({ ok: false, error: "unreadable" });
  });

  it("drops data hidden after the end of a JPEG", async () => {
    const marker = Buffer.from("TRAILING-PAYLOAD-MARKER");
    const r = await processCover(Buffer.concat([await solid(900, 500).jpeg().toBuffer(), marker]));
    if (!r.ok) return; // a strict decoder may refuse it, which is also safe
    expect(r.large.includes(marker)).toBe(false);
    expect(r.thumb.includes(marker)).toBe(false);
  });

  it("keeps even a very noisy photo under the 1 MB bucket limit", async () => {
    const w = 1600, h = 900;
    const raw = Buffer.alloc(w * h * 3);
    for (let k = 0; k < raw.length; k++) raw[k] = (k * 2654435761) >>> 24; // pseudo-random noise
    const noisy = await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
    const r = await processCover(noisy);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.large.length).toBeLessThan(900 * 1024);
  });

  it("uses a public bucket name that is different from recaps and avatars", () => {
    expect(COVER_BUCKET).toBe("event-covers");
  });
});
