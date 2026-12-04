import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { cleanup, insertPublishedEvent, signInAs, sql } from "./helpers";

const PREFIX = "E2E Drawer";

// The shared connection is left open on purpose: all specs in a worker share it.
test.afterAll(async () => { await cleanup(PREFIX); });

async function newEvent(ctx: BrowserContext) {
  const me = await signInAs(ctx, "member");
  const title = `${PREFIX} ${Math.random().toString(36).slice(2, 8)}`;
  const ev = await insertPublishedEvent(me.id, title);
  await sql`update events set show_attribution = true, location = 'Taguig, Philippines', note = 'Build night with friends.' where id = ${ev.id}`;
  return { title, slug: ev.slug };
}

/** The list filtered to one event, so its card is always on the page. */
async function openFromList(page: Page, title: string) {
  await page.goto(`/events?q=${encodeURIComponent(title)}`);
  await page.getByRole("link", { name: new RegExp(title) }).click();
  return page.getByRole("dialog", { name: "Event details" });
}

test("events list: pills, search box and search button", async ({ page }) => {
  await page.goto("/events");
  await expect(page.getByRole("heading", { level: 1, name: "Events" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("link", { name: "Upcoming", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Past", exact: true })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search events" }).or(page.getByLabel("Search events"))).toBeVisible();
  await expect(page.getByRole("button", { name: "Search", exact: true })).toBeVisible();
});

test("a card opens the details drawer over the list; Escape closes it", async ({ browser }) => {
  const ctx = await browser.newContext();
  const { title, slug } = await newEvent(ctx);
  const guest = await browser.newPage();
  const dialog = await openFromList(guest, title);
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await expect(dialog.getByRole("heading", { name: title })).toBeVisible();
  await expect(dialog.getByText("Asia/Manila").first()).toBeVisible();
  await expect(guest).toHaveURL(new RegExp(`/events/${slug}$`));
  await guest.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(guest).toHaveURL(/\/events\?q=/);
  await guest.close(); await ctx.close();
});

test("browser back closes the drawer", async ({ browser }) => {
  const ctx = await browser.newContext();
  const { title } = await newEvent(ctx);
  const guest = await browser.newPage();
  const dialog = await openFromList(guest, title);
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await guest.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(guest).toHaveURL(/\/events\?q=/);
  await guest.close(); await ctx.close();
});

test("a direct link opens the full page, not the drawer", async ({ browser }) => {
  const ctx = await browser.newContext();
  const { title, slug } = await newEvent(ctx);
  const guest = await browser.newPage();
  await guest.goto(`/events/${slug}`);
  await expect(guest.getByRole("heading", { level: 1, name: title })).toBeVisible({ timeout: 60_000 });
  await expect(guest.getByRole("link", { name: /Add to calendar/ })).toBeVisible();
  await expect(guest.getByRole("dialog")).toHaveCount(0);
  await guest.close(); await ctx.close();
});

test("a member can answer Going inside the drawer and stays in it", async ({ browser }) => {
  const ctx = await browser.newContext();
  const { title } = await newEvent(ctx);
  const page = await ctx.newPage();
  const dialog = await openFromList(page, title);
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await dialog.getByRole("button", { name: "Going", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Going", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("1 member of this community is coming")).toBeVisible();
  await ctx.close();
});

test("guests see the count in the drawer but no attendee names", async ({ browser }) => {
  const ctx = await browser.newContext();
  const { title } = await newEvent(ctx);
  const member = await ctx.newPage();
  const d1 = await openFromList(member, title);
  await d1.getByRole("button", { name: "Going", exact: true }).click();
  await expect(d1.getByText("1 member of this community is coming")).toBeVisible({ timeout: 30_000 });
  const guest = await browser.newPage();
  const d2 = await openFromList(guest, title);
  await expect(d2.getByText("1 member of this community is coming")).toBeVisible({ timeout: 60_000 });
  await expect(d2.getByRole("link", { name: /^E2E / })).toHaveCount(0);
  await guest.close(); await ctx.close();
});

test("the full event page navigating to its own URL (action redirects, ?msg) never opens the drawer", async ({ browser }) => {
  const ctx = await browser.newContext();
  const { title, slug } = await newEvent(ctx);
  const page = await ctx.newPage();
  await page.goto(`/events/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible({ timeout: 60_000 });
  // Same soft navigation the recap composer and server-action redirects do.
  await page.evaluate((u) => (window as unknown as { next: { router: { push: (u: string) => void } } }).next.router.push(u), `/events/${slug}?msg=error:not_open`);
  await expect(page.getByText("This event has ended or is no longer open for answers.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await ctx.close();
});

test("event links outside the card lists (My events) open the full page", async ({ browser }) => {
  const ctx = await browser.newContext();
  const { title } = await newEvent(ctx);
  const page = await ctx.newPage();
  await page.goto("/my-events");
  await page.getByRole("link", { name: title, exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await ctx.close();
});

test("closing the drawer returns focus to the card that opened it", async ({ browser }) => {
  const ctx = await browser.newContext();
  const { title } = await newEvent(ctx);
  const guest = await browser.newPage();
  const dialog = await openFromList(guest, title);
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(guest.getByRole("link", { name: new RegExp(title) })).toBeFocused();
  await guest.close(); await ctx.close();
});

test("the same event can be opened and closed twice in a row", async ({ browser }) => {
  const ctx = await browser.newContext();
  const { title } = await newEvent(ctx);
  const guest = await browser.newPage();
  const dialog = await openFromList(guest, title);
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await guest.getByRole("link", { name: new RegExp(title) }).click();
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await guest.close(); await ctx.close();
});

test("the drawer slides in, and slides out before it closes", async ({ browser }) => {
  const ctx = await browser.newContext();
  const { title } = await newEvent(ctx);
  const guest = await browser.newPage();
  const dialog = await openFromList(guest, title);
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  expect(await dialog.evaluate((d) => getComputedStyle(d).animationName)).toBe("drawer-in");

  // Read the state in the same tick as the click: still open, now sliding out.
  const right = await guest.evaluate(() => {
    const d = document.querySelector("dialog")!;
    (d.querySelector('button[aria-label="Close"]') as HTMLButtonElement).click();
    return { open: d.open, closing: d.hasAttribute("data-closing"), animation: getComputedStyle(d).animationName };
  });
  expect(right).toEqual({ open: true, closing: true, animation: "drawer-out" });
  await expect(dialog).toHaveCount(0);
  await expect(guest).toHaveURL(/\/events\?q=/);
  await guest.close(); await ctx.close();
});

test("with reduced motion the drawer opens and closes without sliding", async ({ browser }) => {
  const ctx = await browser.newContext();
  const { title } = await newEvent(ctx);
  const guest = await browser.newPage();
  await guest.emulateMedia({ reducedMotion: "reduce" });
  const dialog = await openFromList(guest, title);
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  expect(await dialog.evaluate((d) => getComputedStyle(d).animationName)).toBe("none");
  const open = await guest.evaluate(() => {
    const d = document.querySelector("dialog")!;
    (d.querySelector('button[aria-label="Close"]') as HTMLButtonElement).click();
    return d.open;
  });
  expect(open).toBe(false);
  await expect(guest).toHaveURL(/\/events\?q=/);
  await guest.close(); await ctx.close();
});
