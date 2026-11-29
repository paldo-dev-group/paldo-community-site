// Dev seed: one manual announcement destination. Run: pnpm db:seed
import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  const { db } = await import("../lib/db/client");
  const { announcementDestinations } = await import("../lib/db/schema");
  const { and, eq } = await import("drizzle-orm");

  const { assertDevProject } = await import("../lib/env");
  assertDevProject(process.env, "Seeding");
  const env = process.env.APP_ENV ?? "development";

  const existing = await db.select({ id: announcementDestinations.id }).from(announcementDestinations)
    .where(and(eq(announcementDestinations.label, "Paldo Events (test group)"), eq(announcementDestinations.environment, env)));
  if (existing.length === 0) {
    await db.insert(announcementDestinations).values({
      label: "Paldo Events (test group)", provider: "manual", environment: env, enabled: true,
    });
    console.log(`Seeded destination for environment "${env}".`);
  } else {
    console.log("Destination already exists; nothing to do.");
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
