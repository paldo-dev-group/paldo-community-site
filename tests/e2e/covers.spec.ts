import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { cleanup, signInAs, sql } from "./helpers";

const PREFIX = "E2E Cover";
test.afterAll(async () => { await cleanup(PREFIX); });

const png = (w = 1400, h = 800) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 20, g: 120, b: 200 } } }).png().toBuffer();

async function manualForm(browser: import("@playwright/test").Browser) {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto("/share");
  await expect(page.getByRole("heading", { level: 1, name: "Share an event" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Enter details myself" }).click();
  await expect(page.getByLabel("Title")).toBeVisible();
  return { page, me };
}

async function fillBasics(page: import("@playwright/test").Page, title: string) {
  await page.getByLabel("Event link").fill("https://example.com/cover-test");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Starts").fill("2030-01-15T10:00");
}

test("manual path: upload a cover, submit, and it is stored on the event", async ({ browser }) => {
  const { page, me } = await manualForm(browser);
  const title = `${PREFIX} upload ${Math.random().toString(36).slice(2, 6)}`;
  await fillBasics(page, title);
  await expect(page.getByText("Only upload an image you made or have permission to use")).toBeVisible();

  await page.locator('input[type="file"][name="cover"]').setInputFiles({ name: "my cover.png", mimeType: "image/png", buffer: await png() });
  await expect(page.getByRole("img", { name: "Cover image preview" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page).toHaveURL(/\/my-events\?shared=1/, { timeout: 60_000 });

  const [row] = await sql`select cover_path, cover_thumb_path, cover_origin from events where creator_id = ${me.id} and title = ${title}`;
  expect(row.cover_origin).toBe("upload");
  expect(row.cover_path).toMatch(/\.webp$/);

  // The member sees the cover on their My events row.
  const mine = page.locator("li").filter({ hasText: title });
  await expect(mine.getByRole("img", { name: `Cover image for ${title}` })).toBeVisible();
});

test("a file that is not an image is refused with a plain message and nothing is saved", async ({ browser }) => {
  const { page, me } = await manualForm(browser);
  const title = `${PREFIX} tampered ${Math.random().toString(36).slice(2, 6)}`;
  await fillBasics(page, title);
  await page.locator('input[type="file"][name="cover"]').setInputFiles({
    name: "evil.png", mimeType: "image/png", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
  });
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "JPEG, PNG or WebP" })).toBeVisible({ timeout: 30_000 });
  const rows = await sql`select 1 from events where creator_id = ${me.id} and title = ${title}`;
  expect(rows.length).toBe(0);
});

test("no cover is fine; remove after choosing returns to no cover", async ({ browser }) => {
  const { page, me } = await manualForm(browser);
  const title = `${PREFIX} none ${Math.random().toString(36).slice(2, 6)}`;
  await fillBasics(page, title);
  await page.locator('input[type="file"][name="cover"]').setInputFiles({ name: "c.png", mimeType: "image/png", buffer: await png() });
  await expect(page.getByRole("img", { name: "Cover image preview" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Remove image" }).click();
  await expect(page.getByText("No cover image")).toBeVisible();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page).toHaveURL(/\/my-events\?shared=1/, { timeout: 60_000 });
  const [row] = await sql`select cover_path from events where creator_id = ${me.id} and title = ${title}`;
  expect(row.cover_path).toBeNull();
  await expect(page.locator("li").filter({ hasText: title })).toBeVisible();
  await expect(page.getByRole("img", { name: `Cover image for ${title}` })).toHaveCount(0); // placeholder, not a broken image
});

test("a moderator sees the cover on the review page and can remove it; the file is deleted", async ({ browser }) => {
  const { page, me } = await manualForm(browser);
  const title = `${PREFIX} review ${Math.random().toString(36).slice(2, 6)}`;
  await fillBasics(page, title);
  await page.locator('input[type="file"][name="cover"]').setInputFiles({ name: "c.png", mimeType: "image/png", buffer: await png() });
  await expect(page.getByRole("img", { name: "Cover image preview" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page).toHaveURL(/\/my-events\?shared=1/, { timeout: 60_000 });
  const [before] = await sql`select id, cover_path from events where creator_id = ${me.id} and title = ${title}`;

  const modCtx = await browser.newContext();
  await signInAs(modCtx, "moderator");
  const mod = await modCtx.newPage();
  await mod.goto("/moderation");
  const card = mod.locator("article").filter({ hasText: title });
  await expect(card.getByRole("img", { name: `Cover image for ${title}` })).toBeVisible({ timeout: 60_000 });
  await card.getByRole("button", { name: "Remove cover image" }).click();
  await expect(mod.getByText("Cover image removed")).toBeVisible({ timeout: 30_000 });

  const [after] = await sql`select cover_path from events where id = ${before.id}`;
  expect(after.cover_path).toBeNull();
  const queued = await sql`select 1 from cleanup_tasks where path = ${before.cover_path}`;
  expect(queued.length).toBe(0); // removed right away, nothing left waiting
});
