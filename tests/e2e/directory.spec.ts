import { expect, test } from "@playwright/test";
import { signInAs, sql } from "./helpers";

// Every person this file creates carries the tag in their display name, so searches see only them.
const tag = `gang${Math.random().toString(36).slice(2, 7)}`;

test("members browse the Paldo Gang: header link, role pills, search, card opens the member drawer", async ({ browser }) => {
  const aCtx = await browser.newContext();
  const a = await signInAs(aCtx, "member");
  await sql`update profiles set display_name = ${`${tag} Ana`}, profession = 'designer', headline = 'Product designer' where id = ${a.id}`;
  const bCtx = await browser.newContext();
  const b = await signInAs(bCtx, "member");
  await sql`update profiles set display_name = ${`${tag} Ben`}, profession = 'devops' where id = ${b.id}`;

  const ctx = await browser.newContext();
  await signInAs(ctx, "member");
  const page = await ctx.newPage();
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Paldo Gang" }).click();
  await expect(page).toHaveURL(/\/members$/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { level: 1, name: "All members" })).toBeVisible();
  await expect(page.getByRole("link", { name: "All", exact: true })).toHaveAttribute("aria-current", "page");
  for (const role of ["Developer", "Designer", "Data Engineer", "Cybersecurity", "DevOps", "Cloud Engineer"]) {
    await expect(page.getByRole("navigation", { name: "Filter by role" }).getByRole("link", { name: role, exact: true })).toBeVisible();
  }

  await page.getByLabel("Search members").fill(tag);
  await page.getByRole("button", { name: "Search" }).click();
  const ana = page.getByRole("link", { name: new RegExp(`${tag} Ana`) });
  await expect(ana).toBeVisible({ timeout: 30_000 });
  await expect(ana).toContainText("Designer");
  await expect(page.getByRole("link", { name: new RegExp(`${tag} Ben`) })).toBeVisible();

  await page.goto(`/members?view=devops&q=${tag}`);
  await expect(page.getByRole("link", { name: new RegExp(`${tag} Ben`) })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: new RegExp(`${tag} Ana`) })).toHaveCount(0);

  await page.goto(`/members?q=${tag}`);
  await page.getByRole("link", { name: new RegExp(`${tag} Ana`) }).click();
  const drawer = page.getByRole("dialog", { name: "Member" });
  await expect(drawer).toBeVisible({ timeout: 30_000 });
  await expect(drawer.getByRole("heading", { name: `${tag} Ana` })).toBeVisible();
  await expect(drawer.getByText("Designer", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`/members\\?q=${tag}$`));
  await ctx.close(); await aCtx.close(); await bCtx.close();
});

test("guests see only public profiles and a sign-in hint", async ({ browser }) => {
  const pCtx = await browser.newContext();
  const pub = await signInAs(pCtx, "member");
  await sql`update profiles set display_name = ${`${tag} Pia`}, visibility = 'public' where id = ${pub.id}`;
  const mCtx = await browser.newContext();
  const priv = await signInAs(mCtx, "member");
  await sql`update profiles set display_name = ${`${tag} Max`} where id = ${priv.id}`;

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/members?q=${tag}`);
  await expect(guest.getByRole("link", { name: new RegExp(`${tag} Pia`) })).toBeVisible({ timeout: 60_000 });
  await expect(guest.getByText(`${tag} Max`)).toHaveCount(0);
  await expect(guest.getByText("Sign in to see the whole Paldo Gang")).toBeVisible();
  await pCtx.close(); await mCtx.close();
});

test("a member sets their role and can hide from the directory in Edit profile", async ({ browser }) => {
  const ctx = await browser.newContext();
  const me = await signInAs(ctx, "member");
  await sql`update profiles set display_name = ${`${tag} Kim`} where id = ${me.id}`;
  const page = await ctx.newPage();
  await page.goto("/settings/profile");
  const box = page.getByLabel("Show me in the Paldo Gang directory");
  await expect(box).toBeChecked({ timeout: 60_000 });
  await page.getByLabel("Role").selectOption("cloud_engineer");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible({ timeout: 30_000 });
  expect((await sql`select profession from profiles where id = ${me.id}`)[0].profession).toBe("cloud_engineer");

  await page.goto(`/members?view=cloud_engineer&q=${tag}`);
  await expect(page.getByRole("link", { name: new RegExp(`${tag} Kim`) })).toBeVisible({ timeout: 30_000 });

  await page.goto("/settings/profile");
  await page.getByLabel("Show me in the Paldo Gang directory").uncheck();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible({ timeout: 30_000 });
  await page.goto(`/members?q=${tag}%20Kim`);
  await expect(page.getByRole("heading", { level: 1, name: "All members" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: new RegExp(`${tag} Kim`) })).toHaveCount(0);
  await ctx.close();
});
