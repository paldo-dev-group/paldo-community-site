import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_RECAP_BYTES, processRecapPhoto } from "@/lib/media/recap";

const solid = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 30, g: 120, b: 200 } } });

describe("processRecapPhoto", () => {
  it("fits large photos inside 2048 px and makes a 480 px thumbnail, both WebP", async () => {
    const r = await processRecapPhoto(await solid(3000, 2000).jpeg().toBuffer());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [l, t] = await Promise.all([sharp(r.large).metadata(), sharp(r.thumb).metadata()]);
    expect([l.format, l.width, l.height]).toEqual(["webp", 2048, 1365]);
    expect([t.format, t.width]).toEqual(["webp", 480]);
    expect([r.width, r.height]).toEqual([2048, 1365]);
  });

  it("never enlarges a small photo", async () => {
    const r = await processRecapPhoto(await solid(800, 600).png().toBuffer());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([r.width, r.height]).toEqual([800, 600]);
  });

  it("applies EXIF orientation, then strips all metadata including GPS", async () => {
    const tagged = await solid(300, 200).jpeg()
      .withExif({ IFD0: { Copyright: "photographer-secret" }, IFD3: { GPSLatitudeRef: "N" } })
      .withMetadata({ orientation: 6 }).toBuffer();
    expect((await sharp(tagged).metadata()).exif).toBeDefined(); // the input really has EXIF
    const r = await processRecapPhoto(tagged);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([r.width, r.height]).toEqual([200, 300]); // rotated upright
    for (const out of [r.large, r.thumb]) {
      const m = await sharp(out).metadata();
      expect(m.exif).toBeUndefined();
      expect(m.orientation).toBeUndefined();
      expect(out.includes(Buffer.from("photographer-secret"))).toBe(false);
    }
  });

  it("accepts a large phone-sized JPEG (decoded at reduced size)", async () => {
    const r = await processRecapPhoto(await solid(5000, 4000).jpeg().toBuffer()); // 20 MP
    expect(r.ok).toBe(true);
  });

  it("rejects bad input", async () => {
    expect(await processRecapPhoto(Buffer.alloc(0))).toEqual({ ok: false, error: "empty" });
    expect(await processRecapPhoto(Buffer.from("<svg onload=alert(1)></svg>"))).toEqual({ ok: false, error: "bad_type" });
    expect(await processRecapPhoto(Buffer.from("GIF89a....."))).toEqual({ ok: false, error: "bad_type" });
    expect(await processRecapPhoto(Buffer.alloc(MAX_RECAP_BYTES + 1, 0xff))).toEqual({ ok: false, error: "too_large" });
    expect(await processRecapPhoto(await solid(40, 40).png().toBuffer())).toEqual({ ok: false, error: "too_small" });
    const truncated = (await solid(300, 300).png().toBuffer()).subarray(0, 60);
    expect((await processRecapPhoto(truncated)).ok).toBe(false);
  });

  it("refuses a PNG over the pixel limit (decompression bomb)", async () => {
    const bomb = await solid(5000, 4000).png({ compressionLevel: 9 }).toBuffer(); // 20 MP, tiny on disk
    expect(bomb.length).toBeLessThan(MAX_RECAP_BYTES);
    expect(await processRecapPhoto(bomb)).toEqual({ ok: false, error: "unreadable" });
  });

  it("drops data hidden after the end of a JPEG", async () => {
    const marker = Buffer.from("TRAILING-PAYLOAD-MARKER");
    const r = await processRecapPhoto(Buffer.concat([await solid(300, 300).jpeg().toBuffer(), marker]));
    if (!r.ok) return; // a strict decoder may refuse it, which is also safe
    expect(r.large.includes(marker)).toBe(false);
    expect(r.thumb.includes(marker)).toBe(false);
  });
});
