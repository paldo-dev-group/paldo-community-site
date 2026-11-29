import { expect, test, type Page } from "@playwright/test";
import { cleanup, insertPublishedEvent, signInAs, sql } from "./helpers";

const PREFIX = "E2E Discovery";

// The shared connection is left open on purpose: all specs in a worker share it.
test.afterAll(async () => { await cleanup(PREFIX); });

const title = (s: string) => `${PREFIX} ${s} ${Math.random().toString(36).slice(2, 6)}`;

test("calendar feed, sitemap, robots and structured data only expose public events", async ({ browser, request }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const live = await insertPublishedEvent(me.id, title("live, with; special chars"));
  const hidden = await insertPublishedEvent(me.id, title("not public"));
  await sql`update events set status = 'pending_review', published_at = null where id = ${hidden.id}`;
  const cancelled = await insertPublishedEvent(me.id, title("cancelled"));
  await sql`update events set status = 'cancelled' where id = ${cancelled.id}`;

  // Subscribable feed: published and upcoming only
  const feed = await request.get("/calendar.ics");
  expect(feed.status()).toBe(200);
  expect(feed.headers()["content-type"]).toContain("text/calendar");
  const feedText = await feed.text();
  expect(feedText).toContain("BEGIN:VCALENDAR");
  expect(feedText).toContain(`/events/${live.slug}`);
  expect(feedText).not.toContain(hidden.slug);
  expect(feedText).not.toMatch(/ATTENDEE|ORGANIZER/);
  // A cancelled upcoming event stays in the feed, marked cancelled, so subscribers' calendars update
  const cancelledBlock = feedText.split("BEGIN:VEVENT").find((b) => b.includes(`/events/${cancelled.slug}`)) ?? "";
  expect(cancelledBlock).toContain("STATUS:CANCELLED");

  // One event: public statuses only
  const one = await request.get(`/events/${live.slug}/calendar.ics`);
  expect(one.status()).toBe(200);
  expect(one.headers()["content-disposition"]).toContain(`paldo-${live.slug}.ics`);
  const oneText = await one.text();
  expect(oneText).toContain("STATUS:CONFIRMED");
  expect(oneText).toContain("special chars"); // title text survives
  expect(oneText).toContain("\\,"); // ...with the comma escaped
  expect((await request.get(`/events/${cancelled.slug}/calendar.ics`)).status()).toBe(200);
  expect(await (await request.get(`/events/${cancelled.slug}/calendar.ics`)).text()).toContain("STATUS:CANCELLED");
  expect((await request.get(`/events/${hidden.slug}/calendar.ics`)).status()).toBe(404);
  const missing = await request.get(`/events/does-not-exist/calendar.ics`);
  expect(missing.status()).toBe(404);
  expect(missing.headers()["cache-control"]).toContain("s-maxage=60"); // absorbed by the CDN, not the database

  // Sitemap: public pages only
  const mapRes = await request.get("/sitemap.xml");
  expect(mapRes.headers()["content-type"]).toContain("application/xml");
  expect(mapRes.headers()["cache-control"]).toContain("s-maxage=300");
  const map = await mapRes.text();
  expect(map).toContain(`/events/${live.slug}`);
  expect(map).toContain("/privacy");
  expect(map).toContain("/guidelines");
  expect(map).not.toContain(hidden.slug);
  expect(map).not.toContain("/members/");
  expect(map).not.toContain("/moderation");

  // robots.txt
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);
  expect(robots).toContain("Disallow: /moderation");
  expect(robots).toContain("Disallow: /api/");

  // Structured data on the public page: valid JSON, right event, nothing about people
  const guest = await browser.newContext();
  const page = await guest.newPage();
  await page.goto(`/events/${live.slug}`);
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}");
  expect(ld).toMatchObject({ "@context": "https://schema.org", "@type": "Event", eventStatus: "https://schema.org/EventScheduled" });
  expect(ld.name).toContain("live, with; special chars");
  expect(JSON.stringify(ld)).not.toContain(me.displayName);
  await expect(page.getByRole("link", { name: /Add to calendar/ })).toHaveAttribute("href", `/events/${live.slug}/calendar.ics`);

  // A private preview (the sharer looking at their own unpublished event) carries no structured data
  const own = await ctx.newPage();
  await own.goto(`/events/${hidden.slug}`);
  await expect(own.getByText("Only you and moderators can see this page")).toBeVisible();
  await expect(own.locator('script[type="application/ld+json"]')).toHaveCount(0);
  await expect(own.getByRole("link", { name: /Add to calendar/ })).toHaveCount(0);
});

test("privacy notice and guidelines are public, linked from the footer, and marked as drafts", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Privacy notice" }).click();
  await expect(page).toHaveURL(/\/privacy$/, { timeout: 30_000 }); // first visit compiles the page in dev
  await expect(page.getByRole("heading", { level: 1, name: "Privacy notice" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("note")).toContainText("Draft");
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Community guidelines" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Community guidelines" })).toBeVisible({ timeout: 30_000 });
});

/** Structural accessibility checks that need no extra dependency. */
async function structuralProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const s = getComputedStyle(el);
      return s.visibility !== "hidden" && s.display !== "none" && (r.width > 0 || r.height > 0);
    };
    const name = (el: Element) =>
      (el.getAttribute("aria-label") ?? "").trim() ||
      (el.getAttribute("aria-labelledby") ? "labelled" : "") ||
      (el.textContent ?? "").trim() ||
      (el.getAttribute("title") ?? "").trim() ||
      (el.querySelector("img[alt]:not([alt=''])") ? "img" : "");

    if (!document.documentElement.lang) problems.push("missing <html lang>");
    if (!document.title.trim()) problems.push("missing document title");
    const h1 = [...document.querySelectorAll("h1")].filter(visible);
    if (h1.length !== 1) problems.push(`expected one h1, found ${h1.length}`);
    const mains = document.querySelectorAll("main, [role=main]").length;
    if (mains !== 1) problems.push(`expected one main landmark, found ${mains}`);

    let last = 1;
    for (const h of [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(visible)) {
      const level = Number(h.tagName[1]);
      if (level > last + 1) problems.push(`heading level jumps to h${level} ("${(h.textContent ?? "").trim().slice(0, 30)}")`);
      last = level;
    }

    for (const el of document.querySelectorAll("input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea")) {
      const input = el as HTMLInputElement;
      const labelled = (input.labels && input.labels.length > 0) || input.getAttribute("aria-label") || input.getAttribute("aria-labelledby");
      if (!labelled) problems.push(`form control without a label: ${el.outerHTML.slice(0, 80)}`);
    }
    for (const el of document.querySelectorAll("button, a[href]")) {
      if (visible(el) && !name(el)) problems.push(`${el.tagName.toLowerCase()} without a name: ${el.outerHTML.slice(0, 80)}`);
    }
    for (const img of document.querySelectorAll("img")) {
      if (!img.hasAttribute("alt")) problems.push(`img without alt: ${img.outerHTML.slice(0, 80)}`);
    }
    const seen = new Set<string>();
    for (const el of document.querySelectorAll("[id]")) {
      if (seen.has(el.id)) problems.push(`duplicate id "${el.id}"`);
      seen.add(el.id);
    }
    return problems;
  });
}

async function expectAccessible(page: Page, path: string) {
  await page.goto(path);
  await page.locator("h1").first().waitFor({ timeout: 30_000 }).catch(() => {
    throw new Error(`no <h1> appeared on ${path}`);
  });
  expect(await structuralProblems(page), `${path}`).toEqual([]);
}

test("public pages pass the structural accessibility checks and the skip link is first", async ({ page, browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const ev = await insertPublishedEvent(me.id, title("a11y public"), { started: true });

  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused({ timeout: 15_000 });

  for (const path of ["/", "/events", `/events/${ev.slug}`, "/privacy", "/guidelines", "/sign-in", "/events/does-not-exist"]) {
    await expectAccessible(page, path);
  }
});

test("member and moderator pages pass the structural accessibility checks", async ({ browser }) => {
  const memberCtx = await browser.newContext();
  const me = await signInAs(memberCtx, "member");
  const ev = await insertPublishedEvent(me.id, title("a11y member"), { started: true });
  const member = await memberCtx.newPage();
  for (const path of ["/share", "/settings/profile", "/my-events", `/events/${ev.slug}`, `/members/${me.username}`]) {
    await expectAccessible(member, path);
  }

  const modCtx = await browser.newContext();
  await signInAs(modCtx, "moderator");
  const mod = await modCtx.newPage();
  for (const path of ["/moderation", "/moderation/reports", "/moderation/share-queue"]) {
    await expectAccessible(mod, path);
  }
});
