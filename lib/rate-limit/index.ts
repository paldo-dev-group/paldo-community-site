import { and, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { rateLimits } from "@/lib/db/schema";
import { slidingEstimate } from "./estimate";

/** Budgets per member per window. Generous for real use; they stop scripts and runaway clients. */
export const RATE_LIMITS = {
  photoUpload: { max: 30, windowSeconds: 600 },
  eventEdit: { max: 10, windowSeconds: 600 },
  attendance: { max: 60, windowSeconds: 600 },
  profileSave: { max: 10, windowSeconds: 600 },
  report: { max: 10, windowSeconds: 3600 },
  avatar: { max: 10, windowSeconds: 600 },
  socialLink: { max: 30, windowSeconds: 600 },
  recapPost: { max: 20, windowSeconds: 600 },
  shareEvent: { max: 10, windowSeconds: 3600 },
  linkPreview: { max: 10, windowSeconds: 600 },
} as const;
export type RateLimitName = keyof typeof RATE_LIMITS;

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

/**
 * Counts one use of `action` by `memberId` and says whether it is within budget.
 * The count is one atomic upsert, so concurrent requests can't both slip under the limit. Only the member id is
 * stored (no IP). `cost` lets a request that does several things spend several units at once.
 */
export async function checkRateLimit(memberId: string, name: RateLimitName, cost = 1): Promise<RateLimitResult> {
  const { max, windowSeconds } = RATE_LIMITS[name];
  const windowStart = sql`to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds})`;
  const [row] = await db
    .insert(rateLimits)
    .values({ memberId, action: name, windowStart, count: cost })
    .onConflictDoUpdate({
      target: [rateLimits.memberId, rateLimits.action, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + ${cost}` },
    })
    .returning({ count: rateLimits.count });
  // Housekeeping on about 1 call in 200, so the table can't grow without bound and no single request pays for it.
  if (Math.random() < 0.005) void pruneRateLimits().catch(() => {});

  // Only look at the previous window when the current one alone is still under budget.
  if (row.count > max) return retry(windowSeconds);
  const prev = await db.execute<{ previous: number | null; fraction: number }>(sql`
    select
      (select count from rate_limits where member_id = ${memberId} and action = ${name}
         and window_start = to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds}) - make_interval(secs => ${windowSeconds})) as previous,
      mod(extract(epoch from now()), ${windowSeconds}) / ${windowSeconds} as fraction`);
  const { previous, fraction } = prev[0];
  if (slidingEstimate(Number(previous ?? 0), row.count, Number(fraction)) <= max) return { ok: true };
  return retry(windowSeconds);
}

async function retry(windowSeconds: number): Promise<RateLimitResult> {
  const [{ remaining }] = await db.execute<{ remaining: number }>(
    sql`select ceil(${windowSeconds} - mod(extract(epoch from now()), ${windowSeconds}))::int as remaining`,
  );
  return { ok: false, retryAfterSeconds: Math.max(1, Number(remaining)) };
}

export async function pruneRateLimits(): Promise<void> {
  await db.delete(rateLimits).where(and(lt(rateLimits.windowStart, sql`now() - interval '2 hours'`)));
}
