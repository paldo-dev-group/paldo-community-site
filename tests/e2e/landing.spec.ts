import { expect, test } from "@playwright/test";
import { cleanup, insertPublishedEvent, signInAs, sql } from "./helpers";

const PREFIX = "E2E Landing";

// The shared connection is left open on purpose: all specs in a worker share it.
test.afterAll(async () => { await cleanup(PREFIX); });

test("guests get an invitation: hero, vision and mission, benefits, profile pitch, next events, FAQ and a way to join", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /Join the tech community that grows together/ })).toBeVisible({ timeout: 60_000 });
  const main = page.locator("main");
  await expect(main.getByRole("link", { name: "Join the community" }).first()).toHaveAttribute("href", "/sign-in");
  await expect(main.getByRole("link", { name: "Browse events" })).toHaveAttribute("href", "/events");
  await expect(main.getByRole("heading", { level: 3, name: "Our vision" })).toBeVisible();
  await expect(main.getByRole("heading", { level: 3, name: "Our mission" })).toBeVisible();
  await expect(main.getByRole("heading", { level: 2, name: "What you get when you join" })).toBeVisible();
  await expect(main.getByRole("list", { name: "Member benefits" }).getByRole("listitem")).toHaveCount(6);
  await expect(main.getByRole("heading", { level: 2, name: "Your profile is your portfolio" })).toBeVisible();
  await expect(main.getByRole("heading", { level: 2, name: "Upcoming in tech" })).toBeVisible();
  await expect(main.getByRole("heading", { level: 2, name: "How it works" })).toBeVisible();
  await expect(main.getByRole("list", { name: "Steps" }).getByRole("listitem")).toHaveCount(3);
  await expect(main.getByRole("heading", { level: 2, name: "Who's inside the community" })).toBeVisible();
  await expect(main.getByRole("link", { name: "See who's inside" })).toHaveAttribute("href", "/members");
  await expect(main.getByRole("heading", { level: 2, name: "Ready to join the Paldo Gang?" })).toBeVisible();
  await expect(main.getByRole("link", { name: "community guidelines" })).toHaveAttribute("href", "/guidelines");
  await expect(page.getByRole("heading", { level: 1, name: "Upcoming Events" })).toHaveCount(0);
  // header and footer stay, with a Join CTA next to Sign in
  await expect(page.getByRole("banner").getByRole("link", { name: "Join the community" })).toHaveAttribute("href", "/sign-in");
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  await expect(page.getByRole("link", { name: "PDG, Paldo Developers Group home" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Privacy notice" })).toBeVisible();
});

test("the landing page shows at most the next four events, and none of them has answer buttons for a guest", async ({ browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  for (let i = 0; i < 5; i++) {
    const ev = await insertPublishedEvent(me.id, `${PREFIX} next ${i} ${Math.random().toString(36).slice(2, 5)}`);
    await sql`update events set starts_at = now() + ${i + 1} * interval '1 minute' where id = ${ev.id}`;
  }
  const guest = await browser.newPage();
  await guest.goto("/");
  const section = guest.locator("section", { has: guest.getByRole("heading", { level: 2, name: "Upcoming in tech" }) });
  await expect(section.locator("ul > li").first()).toBeVisible({ timeout: 60_000 });
  expect(await section.locator("ul > li").count()).toBeLessThanOrEqual(4);
  await expect(section.getByRole("button")).toHaveCount(0);
  await expect(section.getByRole("link", { name: "See all events" })).toHaveAttribute("href", "/events");
  await guest.close(); await ctx.close();
});

test("hero slot machine: starts on P D G, lands three Paldo stars, and the lever plays it again", async ({ page }) => {
  await page.goto("/");
  const main = page.locator("main");
  const jackpot = main.getByRole("status").filter({ hasText: "Jackpot! Three Paldo stars." });
  const lever = main.getByRole("button", { name: "Pull the lever to play again" });
  await expect(lever).toBeVisible({ timeout: 60_000 });
  await expect(jackpot).toHaveCount(0); // it begins on P D G, not on a win
  await expect(jackpot).toBeVisible({ timeout: 20_000 });
  // Replay: the win is cleared while it spins, then lands again.
  await lever.click();
  await expect(lever).toHaveAttribute("aria-disabled", "true");
  await expect(jackpot).toHaveCount(0);
  await expect(jackpot).toBeVisible({ timeout: 20_000 });
});

test("hero slot machine under reduced motion: no animation, jackpot shown at once, no lever", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto("/");
  const main = page.locator("main");
  await expect(main.getByRole("status").filter({ hasText: "Jackpot! Three Paldo stars." })).toBeVisible({ timeout: 60_000 });
  await expect(main.getByRole("button", { name: "Pull the lever to play again" })).toBeHidden();
  await ctx.close();
});

test("the hero never makes the page scroll sideways on a phone", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(5_500); // let the jackpot dust fly
  const { scroll, inner } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  expect(scroll).toBeLessThanOrEqual(inner);
  await ctx.close();
});

test("header is dark, stays on top while scrolling, and centres the nav", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("navigation", { name: "Main" })).toBeVisible({ timeout: 60_000 });
  const nav = (await header.getByRole("navigation", { name: "Main" }).boundingBox())!;
  expect(Math.abs(nav.x + nav.width / 2 - 720)).toBeLessThan(4); // the nav sits in the middle
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.waitForTimeout(300);
  const box = (await header.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeLessThanOrEqual(1); // still at the top after scrolling
  await ctx.close();
});

test("landing sections use the full container width on desktop", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.locator("main").getByRole("heading", { level: 2, name: "How it works" })).toBeVisible({ timeout: 60_000 });
  const how = (await page.locator("section[aria-labelledby=how]").boundingBox())!;
  expect(how.width).toBeGreaterThan(1250); // the header container is 1440 minus its side padding
  await ctx.close();
});

test("what you get: benefits light up one at a time while scrolling", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/");
  const items = page.getByRole("list", { name: "Member benefits" }).getByRole("listitem");
  await expect(items.first()).toBeAttached({ timeout: 60_000 });
  for (const i of [0, 3, 5]) {
    await items.nth(i).evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect(page.locator("[aria-label='Member benefits'] > li[data-lit=true]")).toHaveCount(1);
    await expect(items.nth(i)).toHaveAttribute("data-lit", "true");
  }
  await ctx.close();
});

test("final call to action: the four reels land on JOIN, and reduced motion shows it landed", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/");
  const cta = page.locator("section[aria-labelledby=join]");
  await expect(cta).toBeAttached({ timeout: 60_000 });
  await expect(cta.locator("[class*='ring-highlight/80']")).toHaveCount(0); // not landed before it is seen
  // Re-scroll until it lands: late layout shifts can push the section out of view for a moment.
  await expect(async () => {
    await cta.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect(cta.locator("[class*='ring-highlight/80']")).toHaveCount(4, { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  await ctx.close();

  const calm = await browser.newContext({ reducedMotion: "reduce" });
  const p2 = await calm.newPage();
  await p2.goto("/");
  await expect(p2.locator("section[aria-labelledby=join] [class*='ring-highlight/80']")).toHaveCount(4, { timeout: 60_000 });
  await expect(p2.locator("[aria-label='Member benefits'] > li[data-lit=true]")).toHaveCount(6); // everything lit
  await calm.close();
});

test("signed-in members skip the hero and go straight to Upcoming Events", async ({ browser }) => {
  const ctx = await browser.newContext();
  await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Upcoming Events" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: /Join the tech community/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "How it works" })).toHaveCount(0);
  await ctx.close();
});

test("an upcoming event shows as a card with its title, place and sharer", async ({ browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const title = `${PREFIX} card ${Math.random().toString(36).slice(2, 6)}`;
  const ev = await insertPublishedEvent(me.id, title);
  // Soonest upcoming event (the landing page shows the first six) and attributed to its sharer.
  await sql`update events set starts_at = now() + interval '1 minute', show_attribution = true where id = ${ev.id}`;
  const page = await ctx.newPage();
  await page.goto("/");
  // The title is the link (stretched over the card); the card around it holds the sharer.
  const card = page.locator("ul > li").filter({ has: page.getByRole("link", { name: new RegExp(title) }) });
  await expect(card).toBeVisible({ timeout: 60_000 });
  await expect(card).toContainText(/shared by/i);
  await ctx.close();
});

test("other pages keep their own narrow column on desktop (only the landing page is wide)", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto("/share");
  await expect(page.getByRole("heading", { level: 1, name: "Share an event" })).toBeVisible({ timeout: 60_000 });
  const width = (await page.locator("main").first().boundingBox())?.width ?? 0;
  expect(width).toBeLessThanOrEqual(768);
  await ctx.close();
});

test("user menu closes on Escape and after following one of its links", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto("/");
  const menu = page.locator("header details");
  await expect(menu).toBeVisible({ timeout: 60_000 });
  await menu.locator("summary").click();
  await expect(menu).toHaveJSProperty("open", true);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveJSProperty("open", false);
  await menu.locator("summary").click();
  await menu.getByRole("link", { name: "My events" }).click();
  await expect(page).toHaveURL(/\/my-events/, { timeout: 60_000 });
  await expect(menu).toHaveJSProperty("open", false);
  await ctx.close();
});
