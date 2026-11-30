import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { readCoverInput } from "@/lib/events/cover-input";
import { MAX_COVER_BYTES } from "@/lib/media/cover";

const png = (w = 1300, h = 700) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 10, g: 140, b: 90 } } }).png().toBuffer();
const form = (entries: Record<string, string | File>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};
const file = (bytes: Buffer | Uint8Array, name = "c.png", type = "image/png") => new File([bytes as BlobPart], name, { type });

describe("readCoverInput", () => {
  it("means no change when the form has no cover", async () => {
    expect(await readCoverInput(form({ title: "x" }))).toEqual({ ok: true, remove: false });
  });

  it("ignores an empty file input (the browser sends an empty file when nothing was chosen)", async () => {
    expect(await readCoverInput(form({ cover: file(Buffer.alloc(0), "", "application/octet-stream") }))).toEqual({ ok: true, remove: false });
  });

  it("re-processes a valid image into cover files; the origin defaults to upload", async () => {
    const r = await readCoverInput(form({ cover: file(await png()) }));
    expect(r.ok && r.cover?.origin).toBe("upload");
    if (!r.ok || !r.cover) throw new Error("expected a cover");
    const meta = await sharp(r.cover.files.large).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 1200, 630]);
  });

  it("keeps the origin 'link' when the form says the cover came from the page, and treats anything else as upload", async () => {
    const f = file(await png());
    const link = await readCoverInput(form({ cover: f, coverOrigin: "link" }));
    expect(link.ok && link.cover?.origin).toBe("link");
    const odd = await readCoverInput(form({ cover: f, coverOrigin: "<script>" }));
    expect(odd.ok && odd.cover?.origin).toBe("upload");
  });

  it("does not trust the declared type: an HTML or SVG file named .png is refused", async () => {
    const r = await readCoverInput(form({ cover: file(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "c.png", "image/png") }));
    expect(r).toEqual({ ok: false, message: "Use a JPEG, PNG or WebP image." });
  });

  it.each([
    ["an oversized file", () => Buffer.alloc(MAX_COVER_BYTES + 1, 0xff), "That image is too large (5 MB at most)."],
    ["a tiny image", () => png(100, 100), "That image is too small (at least 200 pixels wide and tall)."],
    ["a broken image", async () => (await png()).subarray(0, 60), "We couldn't read that image."],
  ])("refuses %s with a plain message", async (_name, make, message) => {
    expect(await readCoverInput(form({ cover: file(await make()) }))).toEqual({ ok: false, message });
  });

  it("ignores a cover field that is plain text rather than a file", async () => {
    expect(await readCoverInput(form({ cover: "data:image/png;base64,AAAA" }))).toEqual({ ok: true, remove: false });
  });

  it("passes the remove request through, and a new file wins over it", async () => {
    expect(await readCoverInput(form({ removeCover: "on" }))).toEqual({ ok: true, remove: true });
    const both = await readCoverInput(form({ removeCover: "on", cover: file(await png()) }));
    expect(both.ok && both.remove).toBe(false);
    expect(both.ok && both.cover).toBeDefined();
  });
});
