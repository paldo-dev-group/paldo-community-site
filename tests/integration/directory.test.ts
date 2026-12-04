import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { profileSocialLinks } from "@/lib/db/schema";
import { listDirectory } from "@/lib/profiles/queries";
import { updateProfileDetails } from "@/lib/profiles/service";
import { parseProfileEdit } from "@/lib/validation/profile";
import { Fixture } from "./helpers";

const fx = new Fixture();
// One tag per run, put in every display name, so searches only see this run's people.
const tag = `dir${Math.random().toString(36).slice(2, 8)}`;
const names = (r: Awaited<ReturnType<typeof listDirectory>>) => r.members.map((m) => m.displayName);

let publicDev: Awaited<ReturnType<Fixture["user"]>>;
beforeAll(async () => {
  publicDev = await fx.user("member", { displayName: `${tag} Alice`, visibility: "public", profession: "developer", headline: "Rust and Go", skills: ["Kubernetes"] });
  await fx.user("member", { displayName: `${tag} Bob`, visibility: "members", profession: "designer" });
  await fx.user("member", { displayName: `${tag} Carol`, visibility: "public", listedInDirectory: false, profession: "developer" });
  await fx.user("member", { displayName: `${tag} Dave`, visibility: "public", accountStatus: "suspended", profession: "developer" });
  await fx.user("member", { displayName: `${tag} Erin 100%`, visibility: "members", profession: null });
  await db.insert(profileSocialLinks).values({ profileId: publicDev.id, platform: "github", url: "https://github.com/alice-it", sortOrder: 0 });
});
afterAll(async () => { await fx.cleanup(); });

describe("Paldo Gang directory", () => {
  it("members see every listed active member, sorted by name; unlisted and suspended never appear", async () => {
    const r = await listDirectory({ signedIn: true, q: tag });
    expect(names(r)).toEqual([`${tag} Alice`, `${tag} Bob`, `${tag} Erin 100%`]);
  });

  it("guests see only listed members who made their profile public", async () => {
    const r = await listDirectory({ signedIn: false, q: tag });
    expect(names(r)).toEqual([`${tag} Alice`]);
  });

  it("filters by role", async () => {
    expect(names(await listDirectory({ signedIn: true, q: tag, profession: "designer" }))).toEqual([`${tag} Bob`]);
    expect(names(await listDirectory({ signedIn: true, q: tag, profession: "developer" }))).toEqual([`${tag} Alice`]);
  });

  it("searches name, username, headline and skills; wildcards match literally", async () => {
    expect(names(await listDirectory({ signedIn: true, q: "rust and go" })).filter((n) => n.startsWith(tag))).toEqual([`${tag} Alice`]);
    expect(names(await listDirectory({ signedIn: true, q: "kubernetes" })).filter((n) => n.startsWith(tag))).toEqual([`${tag} Alice`]);
    expect(names(await listDirectory({ signedIn: true, q: publicDev.username }))).toEqual([`${tag} Alice`]);
    expect(names(await listDirectory({ signedIn: true, q: `${tag} Erin 100%` }))).toEqual([`${tag} Erin 100%`]);
    expect(names(await listDirectory({ signedIn: true, q: `${tag}%` }))).toEqual([]); // "%" is not a wildcard
    expect(names(await listDirectory({ signedIn: true, q: `${tag}_Alice` }))).toEqual([]); // "_" is not a wildcard
  });

  it("pages through results", async () => {
    const p1 = await listDirectory({ signedIn: true, q: tag, page: 1, pageSize: 2 });
    const p2 = await listDirectory({ signedIn: true, q: tag, page: 2, pageSize: 2 });
    expect(names(p1)).toEqual([`${tag} Alice`, `${tag} Bob`]);
    expect(p1.hasMore).toBe(true);
    expect(names(p2)).toEqual([`${tag} Erin 100%`]);
    expect(p2.hasMore).toBe(false);
  });

  it("returns what a card needs, including the platforms of the member's links", async () => {
    const [alice] = (await listDirectory({ signedIn: true, q: `${tag} Alice` })).members;
    expect(alice).toMatchObject({ username: publicDev.username, profession: "developer", headline: "Rust and Go", platforms: ["github"] });
  });

  it("saving the profile stores the role, and unticking the box removes the member from the directory", async () => {
    const m = await fx.user("member", { displayName: `${tag} Frank` });
    const form = { displayName: `${tag} Frank`, headline: "", bio: "", location: "", skills: "", openTo: [], visibility: "members" };
    const listed = parseProfileEdit({ ...form, profession: "devops", listedInDirectory: "on" });
    if (!listed.ok) throw new Error("invalid");
    expect(await updateProfileDetails(m, listed.data)).toEqual({ ok: true });
    expect((await listDirectory({ signedIn: true, q: `${tag} Frank`, profession: "devops" })).members).toHaveLength(1);

    const hidden = parseProfileEdit({ ...form, profession: "devops", listedInDirectory: null });
    if (!hidden.ok) throw new Error("invalid");
    expect(await updateProfileDetails(m, hidden.data)).toEqual({ ok: true });
    expect((await listDirectory({ signedIn: true, q: `${tag} Frank` })).members).toHaveLength(0);
  });

  it("ignores control characters in the search instead of failing (Postgres rejects NUL bytes)", async () => {
    await expect(listDirectory({ signedIn: false, q: `\u0000${tag}` })).resolves.toMatchObject({ members: [{ displayName: `${tag} Alice` }] });
    await expect(listDirectory({ signedIn: true, q: "\u0000\u001f" })).resolves.toHaveProperty("members");
  });
});
