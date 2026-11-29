import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { cleanup, insertPublishedEvent, signInAs, sql } from "./helpers";

const PREFIX = "E2E Meetup";

// The shared connection is left open on purpose: all specs in a worker share it.
test.afterAll(async () => { await cleanup(PREFIX); });

test("a member edits their profile; members-only profiles are hidden from guests until made public", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const me = await signInAs(ctx, "member");

  await page.goto("/settings/profile");
  await page.getByLabel("Headline").fill("Full-stack dev");
  await page.getByLabel("Bio").fill("I build things.");
  await page.getByLabel("Skills").fill("TypeScript, React, typescript");
  await page.getByLabel("Collaboration").check();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();

  // Links: GitHub is detected, a spoofed host is just a website, bad links are rejected
  await page.getByLabel("Add a link").fill("github.com/e2e-user");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("github.com/e2e-user")).toBeVisible();
  await page.getByLabel("Add a link").fill("https://github.com.evil.example/x");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("github.com.evil.example/x")).toBeVisible();
  await page.getByLabel("Add a link").fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Only https" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Links (2/10)" })).toBeVisible();
  const [{ n }] = await sql`select count(*)::int as n from profile_social_links where profile_id = ${me.id} and url like 'javascript:%'`;
  expect(n).toBe(0); // the rejected link was never stored

  // Avatar upload (a real JPEG; the server re-encodes it)
  const jpeg = await sharp({ create: { width: 640, height: 480, channels: 3, background: "#2255aa" } }).jpeg().toBuffer();
  await page.getByLabel("Upload a photo").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(page.getByText("Photo updated.")).toBeVisible();
  await page.getByRole("button", { name: "Remove my photo" }).waitFor();
  const bad = Buffer.from("<svg onload=alert(1)></svg>");
  await page.getByLabel("Upload a photo").setInputFiles({ name: "evil.jpg", mimeType: "image/jpeg", buffer: bad });
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "JPEG, PNG or WebP" })).toBeVisible();

  // Own profile page shows everything, with GitHub detected and the spoof as a website
  await page.goto(`/members/${me.username}`);
  await expect(page.getByRole("heading", { name: me.displayName })).toBeVisible();
  await expect(page.getByText("Full-stack dev")).toBeVisible();
  await expect(page.getByText("TypeScript", { exact: true })).toHaveCount(1); // de-duplicated
  await expect(page.getByRole("link", { name: /GitHub/ })).toHaveAttribute("rel", /nofollow/);
  await expect(page.getByRole("link", { name: /Website/ })).toBeVisible();

  // Guest: members-only profile -> sign-in prompt, and the same prompt for a non-existent user
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/members/${me.username}`);
  await expect(guest.getByText("Member profiles are for signed-in members")).toBeVisible();
  await expect(guest.getByText("Full-stack dev")).toHaveCount(0);
  await guest.goto("/members/nobody-here-xyz");
  await expect(guest.getByText("Member profiles are for signed-in members")).toBeVisible();

  // Opt in to public: guest now sees it
  await page.goto("/settings/profile");
  await page.getByLabel("Anyone on the internet").check();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await guest.goto(`/members/${me.username}`);
  await expect(guest.getByRole("heading", { name: me.displayName })).toBeVisible();
});

test("Going / Not going: guests see a count, members see names; ended and cancelled events are closed", async ({ browser }) => {
  const aCtx = await browser.newContext();
  const bCtx = await browser.newContext();
  const a = await aCtx.newPage();
  const b = await bCtx.newPage();
  const guest = await (await browser.newContext()).newPage();
  const userA = await signInAs(aCtx, "member");
  const userB = await signInAs(bCtx, "member");

  const title = `${PREFIX} Attend ${Math.random().toString(36).slice(2, 6)}`;
  const ev = await insertPublishedEvent(userA.id, title);

  await a.goto(`/events/${ev.slug}`);
  await expect(a.getByRole("heading", { name: "0 going · 0 not going" })).toBeVisible();
  await a.getByRole("button", { name: "Going", exact: true }).click();
  await expect(a.getByRole("heading", { name: "1 going · 0 not going" })).toBeVisible();
  await expect(a.getByRole("button", { name: "Going", exact: true })).toHaveAttribute("aria-pressed", "true");

  await b.goto(`/events/${ev.slug}`);
  await expect(b.getByRole("link", { name: userA.displayName })).toBeVisible(); // members see who is going
  await b.getByRole("button", { name: "Not going", exact: true }).click();
  await expect(b.getByRole("heading", { name: "1 going · 1 not going" })).toBeVisible();
  await b.getByRole("button", { name: "Going", exact: true }).click();
  await expect(b.getByRole("heading", { name: "2 going · 0 not going" })).toBeVisible();
  await b.getByRole("button", { name: "Clear my answer" }).click();
  await expect(b.getByRole("heading", { name: "1 going · 0 not going" })).toBeVisible();

  // Guest: count only, no names
  await guest.goto(`/events/${ev.slug}`);
  await expect(guest.getByRole("heading", { name: "1 going" })).toBeVisible();
  await expect(guest.getByText(userA.displayName)).toHaveCount(0);
  await expect(guest.getByRole("link", { name: "Sign in" }).first()).toBeVisible();

  // Event ends: answers close
  await sql`update events set starts_at = now() - interval '6 hours' where id = ${ev.id}`;
  await a.goto(`/events/${ev.slug}`);
  await expect(a.getByText("Answers are closed")).toBeVisible();
  await expect(a.getByRole("button", { name: "Going", exact: true })).toHaveCount(0);

  // Cancelled event: the going member is told on My events
  const ev2 = await insertPublishedEvent(userB.id, `${title} two`);
  await a.goto(`/events/${ev2.slug}`);
  await a.getByRole("button", { name: "Going", exact: true }).click();
  await expect(a.getByRole("heading", { name: "1 going · 0 not going" })).toBeVisible();
  await sql`update events set status = 'cancelled', cancelled_at = now() where id = ${ev2.id}`;
  await a.goto("/my-events");
  await expect(a.getByText("Cancelled events you were going to")).toBeVisible();
  await expect(a.getByRole("link", { name: `${title} two` })).toBeVisible();
});
