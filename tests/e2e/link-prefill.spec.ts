import { expect, test } from "@playwright/test";
import { cleanup, insertPublishedEvent, signInAs } from "./helpers";

// Uses the real hardened fetcher against https://example.com (its page title is "Example Domain").
// Needs internet access; no stubs, so the same code path production uses is exercised.
const PREFIX = "E2E LinkPrefill";
test.afterAll(async () => { await cleanup(PREFIX); });

test("Fill from link fills empty fields, keeps what the member typed, and explains failures", async ({ browser }) => {
  const ctx = await browser.newContext();
  await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto("/share");
  await expect(page.getByRole("heading", { level: 1, name: "Share an event" })).toBeVisible({ timeout: 60_000 });
  const fill = page.getByRole("button", { name: "Fill from link" });
  const status = page.getByRole("status");

  // 1. Success: the empty title is filled from the page.
  await page.getByLabel("Event link").fill("https://example.com/");
  await fill.click();
  await expect(page.getByLabel("Title")).toHaveValue("Example Domain", { timeout: 30_000 });
  await expect(status).toContainText("Check them before submitting");

  // 2. A title the member already typed is never overwritten.
  await page.getByLabel("Title").fill("My own title");
  await fill.click();
  await expect(status).toContainText("Nothing to fill in", { timeout: 30_000 });
  await expect(page.getByLabel("Title")).toHaveValue("My own title");

  // 3. Failures are calm and keep the form as it was.
  await page.getByLabel("Event link").fill("https://this-host-does-not-exist.invalid/");
  await fill.click();
  await expect(status).toContainText("couldn't read details", { timeout: 30_000 });
  await page.getByLabel("Event link").fill("http://example.com/");
  await fill.click();
  await expect(status).toContainText("isn't valid", { timeout: 30_000 });
  await expect(page.getByLabel("Title")).toHaveValue("My own title");

  // 4. A link to a private address is refused without fetching.
  await page.getByLabel("Event link").fill("https://127.0.0.1/");
  await fill.click();
  await expect(status).toContainText("isn't valid", { timeout: 30_000 });
});

test("the edit page for a published event has no Fill from link button", async ({ browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const ev = await insertPublishedEvent(me.id, `${PREFIX} edit ${Math.random().toString(36).slice(2, 6)}`);
  const page = await ctx.newPage();
  await page.goto(`/my-events/${ev.id}/edit`);
  await expect(page.getByLabel("Event link")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Fill from link" })).toHaveCount(0);
});
