// Creates (or updates) the public `avatars` bucket. Run: pnpm db:storage
// Dev/staging only unless you pass APP_ENV explicitly; files are processed WebP, 1 MB max.
import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  const env = process.env.APP_ENV ?? "development";
  if (env === "production") throw new Error("Refusing to run against production from this script.");
  const { createSupabaseAdminClient } = await import("../lib/supabase/admin");
  const supabase = createSupabaseAdminClient();
  const options = { public: true, fileSizeLimit: 1024 * 1024, allowedMimeTypes: ["image/webp"] };

  const { data: existing } = await supabase.storage.getBucket("avatars");
  const { error } = existing
    ? await supabase.storage.updateBucket("avatars", options)
    : await supabase.storage.createBucket("avatars", options);
  if (error) throw error;
  console.log(existing ? "Updated bucket: avatars" : "Created bucket: avatars");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
