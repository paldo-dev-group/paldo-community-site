import { expect, test, type Page } from "@playwright/test";
import { cleanup, insertPublishedEvent, signInAs, sql } from "./helpers";

const PREFIX = "E2E MemberDrawer";
test.afterAll(async () => { await cleanup(PREFIX); });

const softGo = (page: Page, url: string) =>
  page.evaluate((u) => (window as unknown as { next: { router: { push: (u: string) => void } } }).next.router.push(u), url);

test("a member opens another member from the attendee list: drawer with counts, Escape returns to the event", async ({ browser }) => {
  const otherCtx = await browser.newContext();
  const other = await signInAs(otherCtx, "member");
  await sql`update profiles set headline = 'Web Developer at Acme', bio = 'I build things.' where id = ${other.id}`;
  await sql`insert into profile_social_links (profile_id, platform, url, sort_order) values (${other.id}, 'github', 'https://github.com/e2e-someone', 0)`;
  const title = `${PREFIX} ${Math.random().toString(36).slice(2, 7)}`;
  const ev = await insertPublishedEvent(other.id, title);
  await sql`update events set show_attribution = true where id = ${ev.id}`;
  await sql`insert into event_attendance (event_id, profile_id, status) values (${ev.id}, ${other.id}, 'going')`;

  const ctx = await browser.newContext();
  await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto(`/events?q=${encodeURIComponent(title)}`);
  await page.getByRole("link", { name: new RegExp(title) }).click();
  const eventDrawer = page.getByRole("dialog", { name: "Event details" });
  await expect(eventDrawer).toBeVisible({ timeout: 60_000 });

  await expect(eventDrawer.getByRole("link", { name: other.displayName }).first()).toHaveAttribute("href", `/members/${other.username}`);
  await eventDrawer.getByRole("list", { name: "Going" }).getByRole("link", { name: other.displayName }).click();
  const drawer = page.getByRole("dialog", { name: "Member" });
  await expect(drawer).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(new RegExp(`/members/${other.username}$`));
  await expect(drawer.getByRole("heading", { name: other.displayName })).toBeVisible();
  await expect(drawer.getByText("Web Developer at Acme")).toBeVisible();
  await expect(drawer.getByText("I build things.")).toBeVisible();
  const gh = drawer.getByRole("link", { name: /GitHub/ });
  await expect(gh).toHaveAttribute("href", "https://github.com/e2e-someone");
  await expect(gh.getByText("github.com", { exact: true })).toBeVisible(); // the destination is visible, not only in a tooltip
  const counts = drawer.getByRole("list", { name: "Activity" });
  await expect(counts.getByText("Shared")).toBeVisible();
  await expect(counts.getByText("Going")).toBeVisible();
  await expect(counts.getByText("Recaps")).toBeVisible();
  await expect(counts.getByRole("listitem").filter({ hasText: "Going" })).toContainText("1");
  await expect(drawer.getByRole("link", { name: "Edit profile" })).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Member" })).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/events/${ev.slug}$`));

  // A direct visit shows the full page, not a drawer
  await page.goto(`/members/${other.username}`);
  await expect(page.getByRole("heading", { level: 1, name: other.displayName })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await ctx.close(); await otherCtx.close();
});

test("guests: members-only profile and unknown names get the same sign-in prompt; public profile hides Going and Recaps", async ({ browser }) => {
  const sharerCtx = await browser.newContext();
  const sharer = await signInAs(sharerCtx, "member");
  const title = `${PREFIX} guest ${Math.random().toString(36).slice(2, 7)}`;
  const ev = await insertPublishedEvent(sharer.id, title);
  await sql`update events set show_attribution = true where id = ${ev.id}`;

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/events?q=${encodeURIComponent(title)}`);
  await guest.getByRole("link", { name: new RegExp(title) }).click();
  const eventDrawer = guest.getByRole("dialog", { name: "Event details" });
  await expect(eventDrawer).toBeVisible({ timeout: 60_000 });
  // Guests see the sharer's name but no link (usernames stay out of public pages).
  await expect(eventDrawer.getByText(sharer.displayName)).toBeVisible();
  await expect(eventDrawer.getByRole("link", { name: sharer.displayName })).toHaveCount(0);
  await guest.goto("/events");
  await softGo(guest, `/members/${sharer.username}`);
  const drawer = guest.getByRole("dialog", { name: "Member" });
  await expect(drawer).toBeVisible({ timeout: 30_000 });
  await expect(drawer.getByText("Member profiles are for signed-in members")).toBeVisible();
  await expect(drawer.getByText(sharer.displayName)).toHaveCount(0);

  await guest.goto("/events");
  await softGo(guest, "/members/no-such-member-xyz");
  await expect(guest.getByRole("dialog", { name: "Member" }).getByText("Member profiles are for signed-in members")).toBeVisible({ timeout: 30_000 });

  await sql`update profiles set visibility = 'public' where id = ${sharer.id}`;
  await guest.goto("/events");
  await softGo(guest, `/members/${sharer.username}`);
  const pub = guest.getByRole("dialog", { name: "Member" });
  await expect(pub.getByRole("heading", { name: sharer.displayName })).toBeVisible({ timeout: 30_000 });
  const counts = pub.getByRole("list", { name: "Activity" });
  await expect(counts.getByText("Shared")).toBeVisible();
  await expect(counts.getByText("Going")).toHaveCount(0);
  await expect(counts.getByText("Recaps")).toHaveCount(0);
  await sharerCtx.close();
});

test("your own profile opened from settings shows Edit profile", async ({ browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto("/settings/profile");
  await page.getByRole("link", { name: "View your profile" }).click();
  const drawer = page.getByRole("dialog", { name: "Member" });
  await expect(drawer).toBeVisible({ timeout: 60_000 });
  await expect(drawer.getByRole("heading", { name: me.displayName })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Edit profile" })).toHaveAttribute("href", "/settings/profile");
  await ctx.close();
});

test("every social link shows its own brand icon, LinkedIn included (no generic link icon)", async ({ browser }) => {
  const other = await signInAs(await browser.newContext(), "member");
  await sql`insert into profile_social_links (profile_id, platform, url, sort_order) values
    (${other.id}, 'linkedin', 'https://www.linkedin.com/in/e2e-someone', 0),
    (${other.id}, 'github', 'https://github.com/e2e-someone', 1),
    (${other.id}, 'website', 'https://example.dev', 2)`;
  const ctx = await browser.newContext();
  await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto(`/members/${other.username}`);
  const links = page.getByRole("list", { name: /connect/i }).or(page.locator("section", { hasText: "Let's connect" }));
  await expect(links.getByRole("link", { name: /LinkedIn/ }).locator('svg[data-platform="linkedin"]')).toBeVisible({ timeout: 60_000 });
  await expect(links.getByRole("link", { name: /GitHub/ }).locator('svg[data-platform="github"]')).toBeVisible();
  // Websites have no brand: they keep the generic link icon.
  await expect(links.getByRole("link", { name: /Website/ }).locator("svg[data-platform]")).toHaveCount(0);
  await ctx.close();
});
