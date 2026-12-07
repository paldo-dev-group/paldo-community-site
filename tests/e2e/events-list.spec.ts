import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { cleanup, insertPublishedEvent, signInAs, sql } from "./helpers";

const PREFIX = "E2E Timeline";
test.afterAll(async () => { await cleanup(PREFIX); });

async function newEvent(ctx: BrowserContext, location = "Taguig, Philippines") {
  const me = await signInAs(ctx, "member");
  const title = `${PREFIX} ${Math.random().toString(36).slice(2, 8)}`;
  const ev = await insertPublishedEvent(me.id, title);
  await sql`update events set location = ${location} where id = ${ev.id}`;
  return { title, id: ev.id, slug: ev.slug };
}
// Cards are `ul > li`; the day groups around them are `ol > li`.
const card = (page: Page, title: string) => page.locator("ul > li").filter({ has: page.getByRole("link", { name: title }) });

test("the list is a timeline: segmented Upcoming | Past, a day marker, and cards with time, title, place", async ({ browser }) => {
  const { title } = await newEvent(await browser.newContext());
  const guest = await browser.newPage();
  await guest.goto(`/events?q=${encodeURIComponent(title)}`);
  const c = card(guest, title);
  await expect(c).toBeVisible({ timeout: 60_000 });
  await expect(guest.getByRole("link", { name: "Upcoming", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(guest.getByRole("link", { name: "Past", exact: true })).toBeVisible();
  await expect(guest.getByRole("heading", { level: 2 }).filter({ hasText: /\w{3} \d{1,2}/ }).first()).toBeVisible(); // day marker
  await expect(guest.getByRole("heading", { level: 3, name: title })).toBeVisible();
  await expect(c.getByText(/\d{1,2}:\d{2} (AM|PM)/)).toBeVisible();
  await expect(c.getByText("Asia/Manila")).toBeVisible(); // the timezone is always shown
  await expect(c.getByText("Taguig, Philippines")).toBeVisible();
  await guest.close();
});

test("a signed-in member answers from the card: buttons turn into their status, and it sticks", async ({ browser }) => {
  const owner = await browser.newContext();
  const a = await newEvent(owner), b = await newEvent(owner);
  const ctx = await browser.newContext();
  await signInAs(ctx, "member");
  const page = await ctx.newPage();

  await page.goto(`/events?q=${PREFIX}`);
  const ca = card(page, a.title), cb = card(page, b.title);
  await expect(ca.getByRole("button", { name: `Going to ${a.title}`, exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(ca.getByRole("button", { name: `Not going to ${a.title}`, exact: true })).toBeVisible();

  await ca.getByRole("button", { name: `Going to ${a.title}`, exact: true }).click();
  await expect(ca.getByText("Going", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(ca.getByRole("button")).toHaveCount(0);
  await cb.getByRole("button", { name: `Not going to ${b.title}`, exact: true }).click();
  await expect(cb.getByText("Not going", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(cb.getByRole("button")).toHaveCount(0);
  await expect(page).toHaveURL(/\/events\?q=/); // stayed on the list, no drawer opened
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.reload();
  await expect(card(page, a.title).getByText("Going", { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(card(page, b.title).getByText("Not going", { exact: true })).toBeVisible();
  await ctx.close(); await owner.close();
});

test("guests see the going count but no buttons and no names; members see who is going", async ({ browser }) => {
  const owner = await browser.newContext();
  const e = await newEvent(owner);
  const goers = [];
  for (let i = 0; i < 2; i++) {
    const c = await browser.newContext(); goers.push(c);
    const u = await signInAs(c, "member");
    await sql`insert into event_attendance (event_id, profile_id, status) values (${e.id}, ${u.id}, 'going')`;
  }
  const guest = await browser.newPage();
  await guest.goto(`/events?q=${encodeURIComponent(e.title)}`);
  const gc = card(guest, e.title);
  await expect(gc.getByText("2 going")).toBeVisible({ timeout: 60_000 });
  await expect(gc.getByRole("button")).toHaveCount(0);
  await expect(gc.locator("img")).toHaveCount(0);

  const mctx = await browser.newContext();
  await signInAs(mctx, "member");
  const member = await mctx.newPage();
  await member.goto(`/events?q=${encodeURIComponent(e.title)}`);
  const mc = card(member, e.title);
  await expect(mc.getByText("2 going")).toBeAttached({ timeout: 60_000 }); // read by screen readers next to the avatars
  await expect(mc.getByRole("button", { name: `Going to ${e.title}`, exact: true })).toBeVisible();
  for (const c of goers) await c.close();
  await mctx.close(); await owner.close(); await guest.close();
});

test("clicking the empty space beside the buttons still opens the card's drawer; day marker reads with a separator", async ({ browser }) => {
  const { title } = await newEvent(await browser.newContext());
  const ctx = await browser.newContext();
  await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto(`/events?q=${encodeURIComponent(title)}`);
  const going = card(page, title).getByRole("button", { name: `Going to ${title}`, exact: true });
  await expect(going).toBeVisible({ timeout: 60_000 });
  const box = (await going.boundingBox())!;
  await page.mouse.click(box.x + 380, box.y + box.height / 2); // blank part of the answer row
  await expect(page.getByRole("dialog", { name: "Event details" })).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { level: 2 }).filter({ hasText: /\w{3} \d{1,2}, ?\w+day/ }).first()).toBeAttached(); // "Dec 7, Monday"
  await ctx.close();
});

test("an event with an organizer shows who hosts it on the card and the event page", async ({ browser }) => {
  const { title, id, slug } = await newEvent(await browser.newContext());
  await sql`update events set organizer = ${"Notion Philippines"} where id = ${id}`;
  const guest = await browser.newPage();
  await guest.goto(`/events?q=${encodeURIComponent(title)}`);
  await expect(card(guest, title).getByText("By Notion Philippines")).toBeVisible({ timeout: 60_000 });
  await guest.goto(`/events/${slug}`);
  await expect(guest.getByText("Notion Philippines")).toBeVisible();
  await guest.close();
});
