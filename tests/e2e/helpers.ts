import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import type { BrowserContext } from "@playwright/test";
import postgres from "postgres";
import { assertDevProject } from "../../lib/env";

assertDevProject(process.env, "E2E tests"); // dev project only: these tests create and delete real rows. Runs before any client is built.

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(URL_, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
export const sql = postgres(process.env.DATABASE_URL!, { max: 2, prepare: false });


const tag = () => Math.random().toString(36).slice(2, 8);
const created: string[] = [];

export type TestUser = { id: string; email: string; username: string; displayName: string };

/** Creates a throwaway user + profile (dev DB, @paldo.test) and signs the context in with a real session. */
export async function signInAs(
  context: BrowserContext,
  role: "member" | "moderator" | "admin" = "member",
): Promise<TestUser> {
  const t = tag();
  const email = `e2e-${t}@paldo.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  created.push(data.user.id);
  const user = { id: data.user.id, email, username: `e2e-${t}`, displayName: `E2E ${t}` };
  await sql`insert into profiles (id, username, display_name, role, guidelines_accepted_at) values (${user.id}, ${user.username}, ${user.displayName}, ${role}, now())`;

  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const hash = link.data.properties?.hashed_token;
  if (!hash) throw new Error("no token hash");

  // Let the real @supabase/ssr client write the cookies, with the app's exact options.
  const jar: { name: string; value: string }[] = [];
  const ssr = createServerClient(URL_, KEY, {
    cookies: { encode: "tokens-only", getAll: () => jar, setAll: (c) => c.forEach(({ name, value }) => jar.push({ name, value })) },
  });
  const { error: e2 } = await ssr.auth.verifyOtp({ token_hash: hash, type: "magiclink" });
  if (e2) throw e2;
  await context.addCookies(jar.map((c) => ({ name: c.name, value: c.value, url: "http://localhost:3000" })));
  return user;
}

/** Inserts an already-published event (skips the moderation UI, which events.spec.ts covers). */
export async function insertPublishedEvent(creatorId: string, title: string, opts: { started?: boolean } = {}): Promise<{ id: string; slug: string }> {
  const shortId = Math.random().toString(36).slice(2, 10);
  const slug = `e2e-${shortId}`;
  const start = new Date(Date.now() + (opts.started ? -3_600_000 : 5 * 86_400_000)).toISOString();
  const [row] = await sql`insert into events (short_id, slug, creator_id, url, canonical_url, title, starts_at, timezone, status, published_at, show_attribution)
    values (${shortId}, ${slug}, ${creatorId}, ${"https://example.com/" + shortId}, ${"https://example.com/" + shortId}, ${title}, ${start}, 'Asia/Manila', 'published', now(), false) returning id`;
  return { id: row.id as string, slug };
}

export async function cleanup(titlePrefix: string) {
  if (titlePrefix.trim().length < 4) throw new Error("cleanup needs a specific title prefix"); // "" would match every event
  const ev = await sql`select id from events where title like ${titlePrefix + "%"}`;
  const ids = ev.map((e) => e.id as string);
  if (ids.length) {
    // Recap photos live in the private bucket, under <eventId>/.
    const recaps = admin.storage.from("recaps");
    for (const id of ids) {
      const { data: files } = await recaps.list(id, { limit: 1000 });
      if (files?.length) await recaps.remove(files.map((f) => `${id}/${f.name}`));
    }
    const covers = admin.storage.from("event-covers");
    for (const id of ids) {
      const { data: files } = await covers.list(id, { limit: 1000 });
      if (files?.length) await covers.remove(files.map((f) => `${id}/${f.name}`));
    }
    await sql`delete from cleanup_tasks where path like any(${ids.map((i) => `${i}/%`)})`;
    await sql`delete from audit_logs where entity_id = any(${ids})`;
    await sql`delete from events where id = any(${ids})`;
  }
  // Avatar files live in Storage, not the database.
  for (const id of created) {
    const bucket = admin.storage.from("avatars");
    const { data: files } = await bucket.list(id);
    if (files?.length) await bucket.remove(files.map((f) => `${id}/${f.name}`));
  }
  if (created.length) {
    await sql`delete from reports where handled_by = any(${created}::uuid[])`; // handled_by has no cascade
    await sql`delete from audit_logs where actor_id = any(${created}::uuid[])`;
    await sql`delete from profiles where id = any(${created}::uuid[])`;
    for (const id of created) await admin.auth.admin.deleteUser(id);
  }
  created.length = 0;
}
