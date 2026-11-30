// Creates (or updates) the storage buckets. Run: pnpm db:storage
// Development: runs only against the declared dev project (see lib/env.ts).
// Staging or production: set APP_ENV and CONFIRM_SUPABASE_PROJECT_REF=<the project ref in NEXT_PUBLIC_SUPABASE_URL>,
// so a bucket change on a live project is always a deliberate, typed choice. It only creates or updates buckets.
// Files are processed WebP only.
//  - avatars: public, 1 MB max
//  - recaps:  PRIVATE (served only through short-lived signed links), 5 MB max
import { config } from "dotenv";
config({ path: ".env.local" });

const BUCKETS = [
  { name: "avatars", options: { public: true, fileSizeLimit: 1024 * 1024, allowedMimeTypes: ["image/webp"] } },
  { name: "recaps", options: { public: false, fileSizeLimit: 5 * 1024 * 1024, allowedMimeTypes: ["image/webp"] } },
  // Event covers are public like avatars; only processed WebP is ever written (lib/media/cover.ts).
  { name: "event-covers", options: { public: true, fileSizeLimit: 1024 * 1024, allowedMimeTypes: ["image/webp"] } },
];

async function main() {
  const { assertDevProject, supabaseProjectRef } = await import("../lib/env");
  const env = process.env.APP_ENV ?? "development";
  if (env === "development") {
    assertDevProject(process.env, "Storage setup");
  } else {
    const ref = supabaseProjectRef(process.env.NEXT_PUBLIC_SUPABASE_URL);
    if (!ref || process.env.CONFIRM_SUPABASE_PROJECT_REF !== ref) {
      throw new Error(`Refusing to change buckets on a non-dev project. Re-run with CONFIRM_SUPABASE_PROJECT_REF=${ref ?? "<project ref>"} to confirm.`);
    }
  }
  const { createSupabaseAdminClient } = await import("../lib/supabase/admin");
  const supabase = createSupabaseAdminClient();

  for (const { name, options } of BUCKETS) {
    const { data: existing } = await supabase.storage.getBucket(name);
    const { error } = existing
      ? await supabase.storage.updateBucket(name, options)
      : await supabase.storage.createBucket(name, options);
    if (error) throw error;
    console.log(existing ? `Updated bucket: ${name}` : `Created bucket: ${name}`);
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
