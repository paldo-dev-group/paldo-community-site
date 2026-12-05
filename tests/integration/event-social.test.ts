import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listEventSocial, setAttendance } from "@/lib/attendance/service";
import { shareEvent } from "@/lib/events/service";
import { suspendAccount } from "@/lib/accounts/service";
import { Fixture, approveTest } from "./helpers";

const fx = new Fixture();
let mod: Awaited<ReturnType<Fixture["user"]>>;
beforeAll(async () => { await fx.destination(); mod = await fx.user("moderator"); });
afterAll(async () => { await fx.cleanup(); });

async function publishedEvent() {
  const r = await shareEvent(await fx.user("member"), fx.event());
  if (!r.ok) throw new Error(r.error);
  fx.track(r.eventId);
  const a = await approveTest(mod, r.eventId, { announcement: "none" });
  if (!a.ok) throw new Error(a.error);
  return r.eventId;
}

describe("listEventSocial: what each card in the list needs, in one batch", () => {
  it("gives the going count, the viewer's own answer and avatars of who is going (members only)", async () => {
    const e1 = await publishedEvent(), e2 = await publishedEvent(), e3 = await publishedEvent();
    const [a, b, c] = [await fx.user("member"), await fx.user("member"), await fx.user("member")];
    await setAttendance(a, e1, "going");
    await setAttendance(b, e1, "going");
    await setAttendance(c, e1, "not_going");
    await setAttendance(a, e2, "not_going");

    const asA = await listEventSocial([e1, e2, e3], a.id);
    expect(asA.get(e1)).toMatchObject({ going: 2, mine: "going" });
    expect(asA.get(e1)!.avatars.map((p) => p.displayName).sort()).toEqual([a.displayName, b.displayName].sort());
    expect(asA.get(e2)).toMatchObject({ going: 0, mine: "not_going", avatars: [] });
    expect(asA.get(e3)).toMatchObject({ going: 0, mine: null, avatars: [] }); // every requested event has an entry

    const asC = await listEventSocial([e1], c.id);
    expect(asC.get(e1)).toMatchObject({ going: 2, mine: "not_going" });
  });

  it("guests get the count only: no avatars, no names, no answer", async () => {
    const e = await publishedEvent();
    await setAttendance(await fx.user("member"), e, "going");
    const guest = await listEventSocial([e], null);
    expect(guest.get(e)).toEqual({ going: 1, mine: null, avatars: [] });
  });

  it("caps the avatars (default 5) but keeps the full count", async () => {
    const e = await publishedEvent();
    for (let i = 0; i < 7; i++) await setAttendance(await fx.user("member"), e, "going");
    const viewer = await fx.user("member");
    const r = (await listEventSocial([e], viewer.id)).get(e)!;
    expect(r.going).toBe(7);
    expect(r.avatars).toHaveLength(5);
  });

  it("leaves out suspended members, and an empty list needs no query", async () => {
    const e = await publishedEvent();
    const gone = await fx.user("member");
    const stays = await fx.user("member");
    await setAttendance(gone, e, "going");
    await setAttendance(stays, e, "going");
    const admin = await fx.user("admin");
    await suspendAccount(admin, gone.id, "test");
    const r = (await listEventSocial([e], stays.id)).get(e)!;
    expect(r.going).toBe(1);
    expect(r.avatars.map((p) => p.displayName)).toEqual([stays.displayName]);
    expect((await listEventSocial([], stays.id)).size).toBe(0);
  });
});
