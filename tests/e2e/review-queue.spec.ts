import { expect, test } from "@playwright/test";
import { cleanup, insertPublishedEvent, signInAs, sql } from "./helpers";

const PREFIX = "E2E Queue";

test.afterAll(async () => { await cleanup(PREFIX); });

test("review queue: pills, search, decline / unpublish / restore through dialogs", async ({ browser }) => {
  const memberCtx = await browser.newContext();
  const modCtx = await browser.newContext();
  const member = await signInAs(memberCtx, "member");
  await signInAs(modCtx, "moderator");
  const tag = Math.random().toString(36).slice(2, 7);
  const pendingTitle = `${PREFIX} pending ${tag}`;
  const liveTitle = `${PREFIX} live ${tag}`;
  const pending = await insertPublishedEvent(member.id, pendingTitle);
  await sql`update events set status = 'pending_review', published_at = null where id = ${pending.id}`;
  await insertPublishedEvent(member.id, liveTitle);

  const mod = await modCtx.newPage();
  await mod.goto(`/moderation?q=${tag}`);
  await expect(mod.getByRole("heading", { level: 1, name: "Events for review" })).toBeVisible({ timeout: 60_000 });
  await expect(mod.getByRole("link", { name: "To review", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(mod.locator("article", { hasText: pendingTitle })).toBeVisible();
  await expect(mod.locator("article", { hasText: liveTitle })).toHaveCount(0);

  // Decline through its dialog (a reason is required)
  await mod.locator("article", { hasText: pendingTitle }).getByRole("button", { name: "Decline event" }).click();
  const decline = mod.getByRole("dialog", { name: "Decline this event" });
  await decline.getByRole("button", { name: "Reject" }).click();
  await expect(mod.getByText("Please add a short reason")).toBeVisible({ timeout: 30_000 });
  await mod.locator("article", { hasText: pendingTitle }).getByRole("button", { name: "Decline event" }).click();
  await mod.getByRole("dialog", { name: "Decline this event" }).getByLabel("Reason").fill("Duplicate of another event");
  await mod.getByRole("dialog", { name: "Decline this event" }).getByRole("button", { name: "Reject" }).click();
  await expect(mod.getByText("Event rejected.")).toBeVisible({ timeout: 30_000 });

  // Published pill: unpublish with a reason, then restore from the Unpublished pill
  await mod.goto(`/moderation?view=published&q=${tag}`);
  const live = mod.locator("article", { hasText: liveTitle });
  await expect(live).toBeVisible({ timeout: 30_000 });
  await live.getByRole("button", { name: "Unpublish event" }).click();
  const unpublish = mod.getByRole("dialog", { name: "Unpublish this event" });
  await unpublish.getByLabel("Reason").fill("Reported as spam");
  await unpublish.getByRole("button", { name: "Unpublish" }).click();
  await expect(mod.getByText("Event unpublished.")).toBeVisible({ timeout: 30_000 });

  await mod.goto(`/moderation?view=unpublished&q=${tag}`);
  const gone = mod.locator("article", { hasText: liveTitle });
  await expect(gone).toBeVisible({ timeout: 30_000 });
  await gone.getByRole("button", { name: "Restore event" }).click();
  await mod.getByRole("dialog", { name: "Restore this event" }).getByRole("button", { name: "Restore" }).click();
  await expect(mod.getByText("Event restored")).toBeVisible({ timeout: 30_000 });
  await memberCtx.close(); await modCtx.close();
});
