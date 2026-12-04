import { expect, test, type Browser } from "@playwright/test";
import { cleanup, insertPublishedEvent, signInAs, sql } from "./helpers";

const PREFIX = "E2E Approve";

test.beforeAll(async () => {
  const env = process.env.APP_ENV ?? "development";
  const d = await sql`select id from announcement_destinations where environment = ${env} and enabled limit 1`;
  if (d.length === 0) test.skip(true, "run `pnpm db:seed` first");
});
test.afterAll(async () => { await cleanup(PREFIX); });

async function setup(browser: Browser) {
  const memberCtx = await browser.newContext();
  const modCtx = await browser.newContext();
  const member = await signInAs(memberCtx, "member");
  await signInAs(modCtx, "moderator");
  const title = `${PREFIX} ${Math.random().toString(36).slice(2, 7)}`;
  const ev = await insertPublishedEvent(member.id, title);
  await sql`update events set status = 'pending_review', published_at = null where id = ${ev.id}`;
  const mod = await modCtx.newPage();
  await mod.goto("/moderation");
  const card = mod.locator("article", { hasText: title });
  await expect(card).toBeVisible({ timeout: 60_000 });
  return { mod, card, title, ev, close: async () => { await memberCtx.close(); await modCtx.close(); } };
}

test("approving always announces: no announcement choice, then Open WhatsApp / I posted it", async ({ browser }) => {
  const { mod, card, title, ev, close } = await setup(browser);
  await expect(card.getByLabel("Announcement")).toHaveCount(0);
  await card.getByRole("button", { name: "Approve event" }).click();
  await mod.getByRole("dialog", { name: "Approve and share" }).getByRole("button", { name: "Approve and share" }).click();
  const dialog = mod.getByRole("dialog", { name: "Post to Paldo Events" });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  const slug = (await sql`select slug from events where id = ${ev.id}`)[0].slug as string;
  const href = (await dialog.getByRole("link", { name: "Open WhatsApp" }).getAttribute("href")) ?? "";
  expect(href).toMatch(/^https:\/\/wa\.me\/\?text=/);
  expect(decodeURIComponent(href)).toContain(`/events/${slug}`);
  await dialog.getByRole("button", { name: "I posted it" }).click();
  await expect(mod.getByRole("dialog")).toHaveCount(0);
  await expect(mod.getByText("Marked as posted.")).toBeVisible();
  await mod.goto("/moderation/share-queue");
  await expect(mod.locator("article", { hasText: title })).toHaveCount(0);
  await close();
});

test("Later leaves the announcement in the share queue", async ({ browser }) => {
  const { mod, card, title, close } = await setup(browser);
  await card.getByRole("button", { name: "Approve event" }).click();
  await mod.getByRole("dialog", { name: "Approve and share" }).getByRole("button", { name: "Approve and share" }).click();
  const dialog = mod.getByRole("dialog", { name: "Post to Paldo Events" });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole("button", { name: "Later" }).click();
  await expect(mod.getByRole("dialog")).toHaveCount(0);
  await mod.goto("/moderation/share-queue");
  await expect(mod.locator("article", { hasText: title })).toBeVisible();
  await close();
});
