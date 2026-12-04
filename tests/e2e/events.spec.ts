import { expect, test } from "@playwright/test";
import { cleanup, signInAs, sql } from "./helpers";

const PREFIX = "E2E Meetup";
const title = `${PREFIX} ${Math.random().toString(36).slice(2, 7)}`;

test.beforeAll(async () => {
  // Ensure a dev destination exists so approval creates a share-queue job.
  const env = process.env.APP_ENV ?? "development";
  const d = await sql`select id from announcement_destinations where environment = ${env} and enabled limit 1`;
  if (d.length === 0) test.skip(true, "run `pnpm db:seed` first");
});
test.afterAll(async () => { await cleanup(PREFIX); });

function futureLocal(days: number) {
  const d = new Date(Date.now() + days * 86_400_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T18:30`;
}

test("guests are sent to sign in and members cannot reach moderation", async ({ page, context }) => {
  await page.goto("/share");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fshare/);

  await signInAs(context, "member");
  await page.goto("/moderation");
  await expect(page).toHaveURL(/error=forbidden/);
});

test("share -> review -> publish -> share queue", async ({ browser }) => {
  const memberCtx = await browser.newContext();
  const modCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const member = await memberCtx.newPage();
  const mod = await modCtx.newPage();
  const guest = await guestCtx.newPage();
  await signInAs(memberCtx, "member");
  await signInAs(modCtx, "moderator");

  // Member shares an event
  await member.goto("/share");
  await member.getByRole("button", { name: "Enter details myself" }).click(); // manual path: no fetching in this test
  await member.getByLabel("Event link").fill("https://example.com/e2e-" + Date.now());
  await member.getByLabel("Title").fill(title);
  await member.getByLabel("Starts").fill(futureLocal(10));
  await member.getByRole("button", { name: "Submit for review" }).click();
  await expect(member).toHaveURL(/\/my-events\?shared=1/);
  await expect(member.getByText("waiting for a moderator")).toBeVisible();
  await expect(member.getByText(title)).toBeVisible();

  // Not public yet
  await guest.goto("/events?q=" + encodeURIComponent(title));
  await expect(guest.getByText("No events match your search")).toBeVisible();

  // Moderator approves with an announcement
  await mod.goto("/moderation");
  const card = mod.locator("article", { hasText: title });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Approve event" }).click();
  await mod.getByRole("dialog", { name: "Approve and share" }).getByRole("button", { name: "Approve and share" }).click();
  await expect(mod.getByText("Event approved and published.")).toBeVisible();

  // Public now, and the detail page shows the timezone
  await guest.goto("/events?q=" + encodeURIComponent(title));
  await expect(guest.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  await guest.getByRole("link", { name: new RegExp(title) }).click();
  await expect(guest).toHaveURL(/\/events\/[^/?]+$/);
  // A card click opens the details drawer over the list (soft navigation).
  await expect(guest.getByRole("dialog").getByRole("heading", { name: title })).toBeVisible();
  await expect(guest.getByText("Asia/Manila").first()).toBeVisible();

  // Outbound link redirects and does not 500
  const go = await fetch(guest.url() + "/go", { redirect: "manual" });
  expect(go.status).toBe(302);
  expect(go.headers.get("location")).toContain("https://example.com/e2e-");

  // Announcement landed in the share queue; mark it posted
  await mod.goto("/moderation/share-queue");
  const job = mod.locator("article", { hasText: title });
  await expect(job).toBeVisible();
  await expect(job.getByRole("link", { name: "Open in WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
  await job.getByRole("button", { name: "Mark as posted" }).click();
  await expect(mod.getByText("Marked as posted.")).toBeVisible();
  await expect(mod.locator("article", { hasText: title })).toHaveCount(0);

  // Member cannot open the share queue
  await member.goto("/moderation/share-queue");
  await expect(member).toHaveURL(/error=forbidden/);
});

test("request changes -> member edits -> resubmitted", async ({ browser }) => {
  const mCtx = await browser.newContext();
  const modCtx = await browser.newContext();
  const m = await mCtx.newPage();
  const mod = await modCtx.newPage();
  await signInAs(mCtx, "member");
  await signInAs(modCtx, "moderator");
  const t2 = title + " B";

  await m.goto("/share");
  await m.getByRole("button", { name: "Enter details myself" }).click();
  await m.getByLabel("Event link").fill("https://example.com/e2e-b-" + Date.now());
  await m.getByLabel("Title").fill(t2);
  await m.getByLabel("Starts").fill(futureLocal(12));
  await m.getByRole("button", { name: "Submit for review" }).click();
  await expect(m).toHaveURL(/shared=1/);

  await mod.goto("/moderation");
  const card = mod.locator("article", { hasText: t2 });
  await card.getByRole("button", { name: "Decline event" }).click();
  const decline = mod.getByRole("dialog", { name: "Decline this event" });
  await decline.getByLabel("Reason").fill("Please add a location");
  await decline.getByRole("button", { name: "Request changes" }).click();
  await expect(mod.getByText("Changes requested.")).toBeVisible();

  await m.goto("/my-events");
  await expect(m.getByText("Please add a location")).toBeVisible();
  await m.getByRole("link", { name: "Edit and resubmit" }).click();
  await m.getByLabel("Location (optional)").fill("Makati");
  await m.getByRole("button", { name: "Save changes" }).click();
  await expect(m.getByText("sent back for review")).toBeVisible();

  await mod.goto("/moderation");
  await expect(mod.locator("article", { hasText: t2 })).toBeVisible();
});
