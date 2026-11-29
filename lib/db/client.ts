import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// Server-only. Never import this module from a Client Component.
// `prepare: false` keeps this compatible with Supabase's transaction pooler.

const globalForDb = globalThis as unknown as {
  pgClient?: ReturnType<typeof postgres>;
};

function getClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // DB_POOL_MAX lets tests and small poolers use fewer connections (Supabase session-mode pooler allows 15 clients).
  const max = Number(process.env.DB_POOL_MAX) || 10;
  return postgres(url, { prepare: false, max });
}

const client = globalForDb.pgClient ?? getClient();
if (process.env.NODE_ENV !== "production") globalForDb.pgClient = client;

export const db = drizzle(client, { schema });
export type Db = typeof db;
export { schema };
