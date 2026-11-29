import { config } from "dotenv";

config({ path: ".env.local" });

// Safety: integration tests create and delete real rows. Dev project only.
if ((process.env.APP_ENV ?? "development") !== "development") {
  throw new Error(`Refusing to run DB integration tests with APP_ENV=${process.env.APP_ENV}`);
}
for (const k of ["DATABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "NEXT_PUBLIC_APP_URL"]) {
  if (!process.env[k]) throw new Error(`${k} is not set (see .env.example)`);
}
// An isolated destination environment so tests never touch real destinations.
process.env.DB_POOL_MAX = "4"; // stay well under the pooler client cap while the dev server is also running
process.env.APP_ENV = `it-${Math.random().toString(36).slice(2, 8)}`;
