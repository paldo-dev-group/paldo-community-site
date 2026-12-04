import { expect, test } from "@playwright/test";
import { cleanup, insertPublishedEvent, signInAs, sql } from "./helpers";

// Uses the real hardened fetcher against https://example.com (its page title is "Example Domain").
// Needs internet access; no stubs, so the same code path production uses is exercised.
const PREFIX = "E2E LinkFirst";
test.afterAll(async () => { await cleanup(PREFIX); });

async function openShare(browser: import("@playwright/test").Browser) {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto("/share");
  await expect(page.getByRole("heading", { level: 1, name: "Share an event" })).toBeVisible({ timeout: 60_000 });
  return { page, me };
}

test("step 1 asks only for the link; Get details opens the form with what the page offered, all editable, then submits", async ({ browser }) => {
  const { page, me } = await openShare(browser);

  // Only the link and the two choices are visible at first.
  await expect(page.getByLabel("Link to fill from")).toBeVisible();
  await expect(page.getByLabel("Title")).toBeHidden();
  await expect(page.getByRole("button", { name: "Get details" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Use link" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Use event info" })).toBeVisible();

  await page.getByLabel("Link to fill from").fill("https://example.com/");
  await page.getByRole("button", { name: "Get details" }).click();

  // The normal form opens, filled from the page, focus on Title, with the "check them" note.
  await expect(page.getByLabel("Title")).toHaveValue("Example Domain", { timeout: 30_000 });
  await expect(page.getByLabel("Title")).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: /./ })).toContainText("Check them before submitting");
  await expect(page.getByLabel("Event link")).toHaveValue("https://example.com/");

  // Everything can be edited and added to, then submitted for review.
  const title = `${PREFIX} ${Math.random().toString(36).slice(2, 6)}`;
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Starts").fill("2030-01-15T10:00");
  await page.getByLabel(/Note/).fill("Added by hand");
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page).toHaveURL(/\/my-events\?shared=1/, { timeout: 60_000 });
  const [row] = await sql`select title, note, status from events where creator_id = ${me.id} and title = ${title}`;
  expect(row).toMatchObject({ title, note: "Added by hand", status: "pending_review" });
});

test("an invalid or private link stays on step 1 with the link kept; an unreadable page opens the form with the link kept", async ({ browser }) => {
  const { page } = await openShare(browser);
  const link = page.getByLabel("Link to fill from");

  await link.fill("http://example.com/");
  await page.getByRole("button", { name: "Get details" }).click();
  await expect(page.locator("#link-error")).toContainText("isn't valid", { timeout: 30_000 });
  await expect(link).toHaveValue("http://example.com/");
  await expect(page.getByLabel("Title")).toBeHidden();

  await link.fill("https://127.0.0.1/");
  await page.getByRole("button", { name: "Get details" }).click();
  await expect(page.locator("#link-error")).toContainText("isn't valid", { timeout: 30_000 });
  await expect(page.getByLabel("Title")).toBeHidden();

  await link.fill("https://this-host-does-not-exist.invalid/");
  await page.getByRole("button", { name: "Get details" }).click();
  await expect(page.getByLabel("Title")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel("Title")).toHaveValue("");
  await expect(page.getByLabel("Event link")).toHaveValue("https://this-host-does-not-exist.invalid/");
  await expect(page.getByRole("status").filter({ hasText: /./ })).toContainText("couldn't read details");
});

test("Use event info opens an empty form without fetching, and Use link returns to the link step", async ({ browser }) => {
  const { page } = await openShare(browser);
  await page.getByRole("button", { name: "Use event info" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("");
  await expect(page.getByLabel("Event link")).toHaveValue("");
  await expect(page.getByLabel("Event link")).toBeFocused();

  await page.getByRole("button", { name: "Use link" }).click();
  await expect(page.getByRole("button", { name: "Get details" })).toBeVisible();
  await expect(page.getByLabel("Title")).toBeHidden();
});

test("the edit page for a published event has no Get details step", async ({ browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const ev = await insertPublishedEvent(me.id, `${PREFIX} edit ${Math.random().toString(36).slice(2, 6)}`);
  const page = await ctx.newPage();
  await page.goto(`/my-events/${ev.id}/edit`);
  await expect(page.getByLabel("Event link")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Get details" })).toHaveCount(0);
});
