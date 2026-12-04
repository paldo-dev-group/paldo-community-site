import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { cleanup, insertPublishedEvent, signInAs } from "./helpers";

const PREFIX = "E2E Recap";

// The shared connection is left open on purpose: all specs in a worker share it.
test.afterAll(async () => { await cleanup(PREFIX); });

test("the upload route refuses bad requests", async ({ browser }) => {
  const guestCtx = await browser.newContext();
  const memberCtx = await browser.newContext();
  await signInAs(memberCtx, "member");
  // The site's own address, as the upload route sees it (it compares Origin with NEXT_PUBLIC_APP_URL).
  const origin = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").origin;
  const url = "/api/recap-photos";
  const png = { name: "x.png", mimeType: "image/png", buffer: Buffer.from("not really a png") };
  const postId = "00000000-0000-4000-8000-000000000000";

  // No sign-in, from the right origin
  expect((await guestCtx.request.post(url, { headers: { origin }, multipart: { postId, file: png } })).status()).toBe(401);
  // Wrong, missing and "null" origins are refused before anything else (even when signed in)
  expect((await memberCtx.request.post(url, { headers: { origin: "https://evil.example" }, multipart: { postId, file: png } })).status()).toBe(403);
  expect((await memberCtx.request.post(url, { multipart: { postId, file: png } })).status()).toBe(403);
  expect((await memberCtx.request.post(url, { headers: { origin: "null" }, multipart: { postId, file: png } })).status()).toBe(403);
  // Right origin, wrong shape
  expect((await memberCtx.request.post(url, { headers: { origin, "content-type": "application/json" }, data: { postId } })).status()).toBe(415);
  expect((await memberCtx.request.post(url, { headers: { origin }, multipart: { file: png } })).status()).toBe(400); // no postId
  expect((await memberCtx.request.post(url, { headers: { origin }, multipart: { postId: "not-a-uuid", file: png } })).status()).toBe(400);
  // Too big: over the cap whatever the content is
  const big = { name: "big.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(11 * 1024 * 1024, 1) };
  expect((await memberCtx.request.post(url, { headers: { origin }, multipart: { postId, file: big } })).status()).toBe(413);
  // Everything valid except the post doesn't exist
  expect((await memberCtx.request.post(url, { headers: { origin }, multipart: { postId, file: png } })).status()).toBe(404);
});

test("a large photo is shrunk in the browser so the upload fits under Vercel's body limit", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const me = await signInAs(ctx, "member");
  const ev = await insertPublishedEvent(me.id, `${PREFIX} large ${Math.random().toString(36).slice(2, 6)}`, { started: true });

  // Noise doesn't compress: a 4000 x 3000 JPEG like this is far larger than 4.5 MB.
  const noisy = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 70 } } })
    .jpeg({ quality: 95 }).toBuffer();
  expect(noisy.length).toBeGreaterThan(6 * 1024 * 1024);

  const uploadSizes: number[] = [];
  page.on("requestfinished", async (r) => {
    if (r.url().endsWith("/api/recap-photos") && r.method() === "POST") uploadSizes.push(Number((await r.allHeaders())["content-length"] ?? 0));
  });

  await page.goto(`/events/${ev.slug}`);
  await page.getByLabel(/^Photos \(JPEG/).setInputFiles({ name: "huge.jpg", mimeType: "image/jpeg", buffer: noisy });
  await page.getByLabel(/Describe huge/).fill("A big photo");
  await page.getByRole("button", { name: "Post recap" }).click();
  await expect(page.getByText("Your recap is posted.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("img", { name: "A big photo" }).first()).toBeVisible();

  await expect.poll(() => uploadSizes.length).toBe(1);
  expect(uploadSizes[0]).toBeGreaterThan(0);
  expect(uploadSizes[0]).toBeLessThan(4_500_000); // what a serverless host would accept
});

test("recap with a photo: members see it, guests only a count, a report takes it down", async ({ browser }) => {
  const aCtx = await browser.newContext();
  const bCtx = await browser.newContext();
  const mCtx = await browser.newContext();
  const a = await aCtx.newPage();
  const b = await bCtx.newPage();
  const m = await mCtx.newPage();
  const guestCtx = await browser.newContext();
  const guest = await guestCtx.newPage();
  const author = await signInAs(aCtx, "member");
  await signInAs(bCtx, "member");
  await signInAs(mCtx, "moderator");

  const title = `${PREFIX} ${Math.random().toString(36).slice(2, 6)}`;
  const upcoming = await insertPublishedEvent(author.id, `${title} upcoming`);
  const ev = await insertPublishedEvent(author.id, title, { started: true });

  // Before the event starts there is no recap section at all.
  await a.goto(`/events/${upcoming.slug}`);
  await expect(a.getByRole("heading", { name: "Recaps" })).toHaveCount(0);

  // Author posts text plus a real JPEG; the server re-encodes it.
  await a.goto(`/events/${ev.slug}`);
  await a.getByLabel("What happened? (optional)").fill("Great talks and good people.");
  const jpeg = await sharp({ create: { width: 900, height: 600, channels: 3, background: "#2255aa" } }).jpeg().toBuffer();
  await a.getByLabel(/^Photos \(JPEG/).setInputFiles({ name: "stage.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await a.getByLabel(/Describe stage.jpg/).fill("The main stage");
  await a.getByRole("button", { name: "Post recap" }).click();
  await expect(a.getByText("Your recap is posted.")).toBeVisible({ timeout: 45_000 }); // create + upload + refresh in dev
  await expect(a.locator("article p", { hasText: "Great talks and good people." })).toBeVisible();
  const thumb = a.getByRole("img", { name: "The main stage" }).first();
  await expect(thumb).toBeVisible();
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0); // the signed redirect really served it

  // A wrong file type is refused in the browser before upload.
  await a.getByLabel(/^Photos \(JPEG/).first().setInputFiles({ name: "x.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
  await expect(a.getByRole("alert").filter({ hasText: "JPEG, PNG or WebP" }).first()).toBeVisible();

  // Guest: a count and a sign-in prompt, no text, no photo, and the photo route refuses.
  await guest.goto(`/events/${ev.slug}`);
  await expect(guest.getByRole("heading", { name: "Recaps (1)" })).toBeVisible();
  await expect(guest.getByText("Great talks and good people.")).toHaveCount(0);
  await expect(guest.getByRole("img", { name: "The main stage" })).toHaveCount(0);
  const photoId = await a.getByRole("img", { name: "The main stage" }).first().evaluate((img: HTMLImageElement) => img.src.split("/api/recap-photos/")[1].split("?")[0]);
  const guestPhoto = await guestCtx.request.get(`/api/recap-photos/${photoId}`, { maxRedirects: 0 });
  expect(guestPhoto.status()).toBe(401);

  // Another member reads it, then reports the photo as "I'm in this photo".
  await b.goto(`/events/${ev.slug}`);
  await expect(b.locator("article p", { hasText: "Great talks and good people." })).toBeVisible();
  await b.getByRole("button", { name: /Open photo 1 of 1/ }).click();
  const lightbox = b.getByRole("dialog");
  await lightbox.getByText("Report this photo").click();
  await lightbox.getByLabel("Reason").selectOption("i_am_in_this_photo");
  await lightbox.getByRole("button", { name: "Send report" }).click();
  await expect(b.getByText("Thanks. A moderator will take a look.")).toBeVisible({ timeout: 20_000 });

  // Moderator sees it in the queue with that reason, and hides it.
  await m.goto("/moderation/reports");
  await expect(m.getByText("I'm in this photo and want it removed").first()).toBeVisible();
  await expect(m.getByRole("link", { name: title, exact: true })).toBeVisible();
  await m.getByRole("button", { name: "Hide it" }).first().click();
  await expect(m.getByText("Hidden. It no longer appears anywhere.")).toBeVisible({ timeout: 20_000 });

  // The photo is gone for members at once, on the page and at its address.
  await b.goto(`/events/${ev.slug}`);
  await expect(b.getByRole("img", { name: "The main stage" })).toHaveCount(0);
  const gone = await bCtx.request.get(`/api/recap-photos/${photoId}`, { maxRedirects: 0 });
  expect(gone.status()).toBe(404);
});
