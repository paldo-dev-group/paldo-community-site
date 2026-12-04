import { expect, test } from "@playwright/test";
import { cleanup, insertPublishedEvent, signInAs, sql } from "./helpers";

const PREFIX = "E2E Mine";
test.afterAll(async () => { await cleanup(PREFIX); });

test("My events: pills, search, withdraw and cancel through dialogs", async ({ browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const tag = Math.random().toString(36).slice(2, 7);
  const pendingTitle = `${PREFIX} pending ${tag}`;
  const liveTitle = `${PREFIX} live ${tag}`;
  const pending = await insertPublishedEvent(me.id, pendingTitle);
  await sql`update events set status = 'pending_review', published_at = null where id = ${pending.id}`;
  const live = await insertPublishedEvent(me.id, liveTitle);

  const page = await ctx.newPage();
  await page.goto("/my-events");
  await expect(page.getByRole("heading", { level: 1, name: "My events" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("link", { name: "All", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("article", { hasText: pendingTitle })).toBeVisible();
  await expect(page.locator("article", { hasText: liveTitle })).toBeVisible();

  await page.getByRole("link", { name: "In review", exact: true }).click();
  await expect(page.locator("article", { hasText: pendingTitle })).toBeVisible();
  await expect(page.locator("article", { hasText: liveTitle })).toHaveCount(0);

  await page.getByRole("link", { name: "Published", exact: true }).click();
  await expect(page.locator("article", { hasText: liveTitle })).toBeVisible();
  await expect(page.locator("article", { hasText: pendingTitle })).toHaveCount(0);

  await page.goto(`/my-events?q=${encodeURIComponent("pending " + tag)}`);
  await expect(page.locator("article", { hasText: pendingTitle })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("article", { hasText: liveTitle })).toHaveCount(0);

  // Withdraw a pending event (confirmation first; Cancel leaves it alone)
  await page.goto("/my-events");
  const pCard = page.locator("article", { hasText: pendingTitle });
  await pCard.getByRole("button", { name: "Withdraw event" }).click();
  await page.getByRole("dialog", { name: "Withdraw this event" }).getByRole("button", { name: "Cancel" }).click();
  expect((await sql`select status from events where id = ${pending.id}`)[0].status).toBe("pending_review");
  await pCard.getByRole("button", { name: "Withdraw event" }).click();
  await page.getByRole("dialog", { name: "Withdraw this event" }).getByRole("button", { name: "Withdraw" }).click();
  await expect.poll(async () => (await sql`select status from events where id = ${pending.id}`)[0].status, { timeout: 30_000 }).toBe("withdrawn");

  // Mark a published event cancelled
  const lCard = page.locator("article", { hasText: liveTitle });
  await lCard.getByRole("button", { name: "Mark event as cancelled" }).click();
  await page.getByRole("dialog", { name: "Mark this event as cancelled" }).getByRole("button", { name: "Mark cancelled" }).click();
  await expect.poll(async () => (await sql`select status from events where id = ${live.id}`)[0].status, { timeout: 30_000 }).toBe("cancelled");
  await ctx.close();
});

test("an event that needs changes shows the moderator note and an Edit and resubmit link", async ({ browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const title = `${PREFIX} changes ${Math.random().toString(36).slice(2, 7)}`;
  const ev = await insertPublishedEvent(me.id, title);
  await sql`update events set status = 'changes_requested', published_at = null where id = ${ev.id}`;
  const page = await ctx.newPage();
  await page.goto("/my-events");
  const card = page.locator("article", { hasText: title });
  await expect(card).toBeVisible({ timeout: 60_000 });
  await expect(card.getByRole("link", { name: "Edit and resubmit" })).toHaveAttribute("href", `/my-events/${ev.id}/edit`);
  await expect(card.getByText("Changes requested")).toBeVisible();
  await ctx.close();
});
