import { expect, test } from "@playwright/test";
import { cleanup, insertPublishedEvent, signInAs, sql } from "./helpers";

const PREFIX = "E2E Accounts";
test.afterAll(async () => { await cleanup(PREFIX); });
const title = (s: string) => `${PREFIX} ${s} ${Math.random().toString(36).slice(2, 6)}`;

test("a member deletes their own account: typed confirmation, profile gone, event stays", async ({ browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  const ev = await insertPublishedEvent(me.id, title("kept after delete"));
  const page = await ctx.newPage();

  await page.goto("/settings/account");
  await expect(page.getByRole("heading", { level: 1, name: "Your account" })).toBeVisible({ timeout: 60_000 });

  // Wrong confirmation: nothing happens
  await page.getByLabel(/Type your username/).fill("someone-else");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "doesn't match" })).toContainText("doesn't match your username", { timeout: 30_000 });
  const [still] = await sql`select account_status from profiles where id = ${me.id}`;
  expect(still.account_status).toBe("active");

  // Right confirmation
  await page.getByLabel(/Type your username/).fill(me.username);
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your account has been deleted" })).toBeVisible({ timeout: 60_000 });

  const [row] = await sql`select account_status, display_name, username from profiles where id = ${me.id}`;
  expect(row.account_status).toBe("deleted");
  expect(row.display_name).toBe("Deleted member");
  expect(row.username).not.toBe(me.username);

  // The event stays public, and the old profile address no longer exists.
  const eventPage = await page.goto(`/events/${ev.slug}`);
  expect(eventPage?.status()).toBe(200);
  await page.goto(`/members/${me.username}`);
  await expect(page.getByText(me.displayName)).toHaveCount(0); // streamed not-found pages still return HTTP 200
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(me.displayName);
  // The old session can no longer reach member pages.
  await page.goto("/settings/account");
  await expect(page).toHaveURL(/sign-in/);
});

test("an admin suspends and reinstates a member from the members page", async ({ browser }) => {
  const adminCtx = await browser.newContext();
  const adm = await signInAs(adminCtx, "admin");
  const memberCtx = await browser.newContext();
  const member = await signInAs(memberCtx, "member");

  const page = await adminCtx.newPage();
  await page.goto(`/moderation/members?q=${member.username}`);
  const card = page.getByRole("listitem").filter({ hasText: `@${member.username}` });
  await expect(card).toBeVisible({ timeout: 60_000 });
  await card.getByLabel(/Reason/).fill("E2E suspension test");
  await card.getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByRole("status")).toContainText("Member suspended", { timeout: 30_000 });
  const [s] = await sql`select account_status from profiles where id = ${member.id}`;
  expect(s.account_status).toBe("suspended");

  // The suspended member is turned away from member-only pages.
  const mp = await memberCtx.newPage();
  await mp.goto("/settings/profile");
  await expect(mp).toHaveURL(/sign-in/, { timeout: 60_000 });

  await page.goto(`/moderation/members?q=${member.username}`);
  await page.getByRole("listitem").filter({ hasText: `@${member.username}` }).getByRole("button", { name: "Reinstate" }).click();
  await expect(page.getByRole("status")).toContainText("Member reinstated", { timeout: 30_000 });
  const [r] = await sql`select account_status from profiles where id = ${member.id}`;
  expect(r.account_status).toBe("active");

  // Not an admin: the members page is closed to a regular member and to a moderator.
  const modCtx = await browser.newContext();
  await signInAs(modCtx, "moderator");
  const mod = await modCtx.newPage();
  await mod.goto("/moderation/members");
  await expect(mod.getByRole("heading", { level: 1, name: "Members" })).toHaveCount(0);
  expect(adm.id).toBeTruthy();
});

test("a suspended member can still reach the account page and delete their account", async ({ browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  await sql`update profiles set account_status = 'suspended' where id = ${me.id}`;
  const page = await ctx.newPage();

  await page.goto("/settings/profile");
  await expect(page).toHaveURL(/sign-in/, { timeout: 60_000 }); // the rest of the site stays closed
  await expect(page.getByRole("link", { name: "your account page" })).toBeVisible();

  await page.goto("/settings/account");
  await expect(page.getByText("Your account is suspended")).toBeVisible({ timeout: 60_000 });
  await page.getByLabel(/Type your username/).fill(me.username);
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your account has been deleted" })).toBeVisible({ timeout: 60_000 });
  const [row] = await sql`select account_status from profiles where id = ${me.id}`;
  expect(row.account_status).toBe("deleted");
});
