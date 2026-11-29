import { config } from "dotenv";
import { assertDevProject } from "../../lib/env";

config({ path: ".env.local" });

// Safety: integration tests create and delete real rows. Dev project only.
assertDevProject(process.env, "DB integration tests");
for (const k of ["DATABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "NEXT_PUBLIC_APP_URL"]) {
  if (!process.env[k]) throw new Error(`${k} is not set (see .env.example)`);
}
// An isolated destination environment so tests never touch real destinations.
process.env.DB_POOL_MAX = "4"; // stay well under the pooler client cap while the dev server is also running
process.env.APP_ENV = `it-${Math.random().toString(36).slice(2, 8)}`;
