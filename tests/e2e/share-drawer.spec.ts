import { expect, test } from "@playwright/test";
import { cleanup, signInAs, sql } from "./helpers";

const PREFIX = "E2E ShareDrawer";
test.afterAll(async () => { await cleanup(PREFIX); });

function futureLocal(days: number) {
  const d = new Date(Date.now() + days * 86_400_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T18:30`;
}

test("+ Event opens the share drawer; Escape closes it; sharing from it lands on My events", async ({ browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto("/events");
  await page.getByRole("link", { name: "+ Event" }).click();

  const drawer = page.getByRole("dialog", { name: "Share new event" });
  await expect(drawer).toBeVisible({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/share$/);
  await expect(drawer.getByRole("button", { name: "Use link" })).toHaveAttribute("aria-pressed", "true");

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/events$/);

  // Reopen, switch to the form, share it
  await page.getByRole("link", { name: "+ Event" }).click();
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: "Use event info" }).click();
  const title = `${PREFIX} ${Math.random().toString(36).slice(2, 7)}`;
  await drawer.getByLabel("Event link").fill("https://example.com/drawer-" + Date.now());
  await drawer.getByLabel("Title").fill(title);
  await drawer.getByLabel("Starts").fill(futureLocal(9));
  // Typed values survive switching tabs
  await drawer.getByRole("button", { name: "Use link" }).click();
  await drawer.getByRole("button", { name: "Use event info" }).click();
  await expect(drawer.getByLabel("Title")).toHaveValue(title);
  await drawer.getByRole("button", { name: "Submit for review" }).click();
  await expect(page).toHaveURL(/\/my-events\?shared=1/, { timeout: 60_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const [row] = await sql`select status from events where creator_id = ${me.id} and title = ${title}`;
  expect(row.status).toBe("pending_review");
});

test("Cancel closes the drawer; a direct visit to /share shows the full page", async ({ browser }) => {
  const ctx = await browser.newContext();
  await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto("/events");
  await page.getByRole("link", { name: "+ Event" }).click();
  const drawer = page.getByRole("dialog", { name: "Share new event" });
  await expect(drawer).toBeVisible({ timeout: 60_000 });
  await drawer.getByRole("button", { name: "Use event info" }).click();
  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/events$/);

  await page.goto("/share");
  await expect(page.getByRole("heading", { level: 1, name: "Share an event" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
