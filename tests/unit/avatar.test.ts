import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_AVATAR_BYTES, processAvatar, sniffImageType } from "@/lib/media/avatar";

const solid = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 40, b: 40 } } });

describe("sniffImageType", () => {
  it("identifies formats by their bytes", async () => {
    expect(sniffImageType(await solid(80, 80).jpeg().toBuffer())).toBe("jpeg");
    expect(sniffImageType(await solid(80, 80).png().toBuffer())).toBe("png");
    expect(sniffImageType(await solid(80, 80).webp().toBuffer())).toBe("webp");
  });
  it("rejects other content even if it claims to be an image", () => {
    expect(sniffImageType(Buffer.from("<svg onload=alert(1)></svg>"))).toBeNull();
    expect(sniffImageType(Buffer.from("GIF89a....."))).toBeNull();
    expect(sniffImageType(Buffer.from("%PDF-1.7"))).toBeNull();
    expect(sniffImageType(Buffer.alloc(0))).toBeNull();
  });
});

describe("processAvatar", () => {
  it("produces square 512 and 128 WebP files", async () => {
    const r = await processAvatar(await solid(900, 600).jpeg().toBuffer());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [l, s] = await Promise.all([sharp(r.large).metadata(), sharp(r.small).metadata()]);
    expect([l.format, l.width, l.height]).toEqual(["webp", 512, 512]);
    expect([s.format, s.width, s.height]).toEqual(["webp", 128, 128]);
  });

  it("strips EXIF/GPS metadata", async () => {
    const withGps = await solid(300, 300).jpeg().withExif({ IFD0: { Copyright: "secret-owner" }, IFD3: { GPSLatitudeRef: "N" } }).toBuffer();
    expect((await sharp(withGps).metadata()).exif).toBeDefined(); // the input really has EXIF
    const r = await processAvatar(withGps);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const out of [r.large, r.small]) {
      expect((await sharp(out).metadata()).exif).toBeUndefined();
      expect(out.includes(Buffer.from("secret-owner"))).toBe(false);
    }
  });

  it("rejects bad input", async () => {
    expect(await processAvatar(Buffer.alloc(0))).toEqual({ ok: false, error: "empty" });
    expect(await processAvatar(Buffer.from("not an image"))).toEqual({ ok: false, error: "bad_type" });
    expect(await processAvatar(Buffer.alloc(MAX_AVATAR_BYTES + 1, 0xff))).toEqual({ ok: false, error: "too_large" });
    expect(await processAvatar(await solid(40, 40).png().toBuffer())).toEqual({ ok: false, error: "too_small" });
    const truncated = (await solid(300, 300).png().toBuffer()).subarray(0, 60);
    expect((await processAvatar(truncated)).ok).toBe(false);
  });

  it("refuses an image over the pixel limit (decompression bomb) without decoding it", async () => {
    // 5000 x 4000 = 20 MP of one colour: tiny as a PNG, huge once decoded.
    const bomb = await solid(5000, 4000).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(MAX_AVATAR_BYTES);
    expect(await processAvatar(bomb)).toEqual({ ok: false, error: "unreadable" });
  });

  it("drops data hidden after the end of a JPEG", async () => {
    const jpeg = await solid(300, 300).jpeg().toBuffer();
    const marker = Buffer.from("TRAILING-PAYLOAD-MARKER");
    const r = await processAvatar(Buffer.concat([jpeg, marker]));
    if (!r.ok) return; // a strict decoder may refuse it, which is also safe
    expect(r.large.includes(marker)).toBe(false);
    expect(r.small.includes(marker)).toBe(false);
  });
});
