// Creates (or updates) the storage buckets. Run: pnpm db:storage
// Dev/staging only; refuses production. Files are processed WebP only.
//  - avatars: public, 1 MB max
//  - recaps:  PRIVATE (served only through short-lived signed links), 5 MB max
import { config } from "dotenv";
config({ path: ".env.local" });

const BUCKETS = [
  { name: "avatars", options: { public: true, fileSizeLimit: 1024 * 1024, allowedMimeTypes: ["image/webp"] } },
  { name: "recaps", options: { public: false, fileSizeLimit: 5 * 1024 * 1024, allowedMimeTypes: ["image/webp"] } },
];

async function main() {
  const env = process.env.APP_ENV ?? "development";
  if (env === "production") throw new Error("Refusing to run against production from this script.");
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
