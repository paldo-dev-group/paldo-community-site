// Environment safety checks. Pure functions over an env object so they can be unit-tested.

type Env = Record<string, string | undefined>;

const REQUIRED_IN_PRODUCTION = [
  "APP_ENV",
  "NEXT_PUBLIC_APP_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "DATABASE_URL",
] as const;

export const APP_ENVS = ["development", "staging", "production"] as const;

/**
 * Problems that must stop a production server from starting. Empty list = fine.
 * Only applies when NODE_ENV is "production" (a deployed or `next start` server).
 */
export function productionEnvProblems(env: Env): string[] {
  if (env.NODE_ENV !== "production") return [];
  const problems: string[] = [];
  for (const name of REQUIRED_IN_PRODUCTION) {
    if (!env[name]?.trim()) problems.push(`${name} is not set`);
  }
  const appEnv = env.APP_ENV?.trim();
  if (appEnv && !(APP_ENVS as readonly string[]).includes(appEnv)) {
    problems.push(`APP_ENV must be one of ${APP_ENVS.join(", ")} (got "${appEnv}")`);
  }
  const appUrl = env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl) {
    try {
      new URL(appUrl);
    } catch {
      problems.push("NEXT_PUBLIC_APP_URL is not a valid URL");
    }
  }
  // Vercel sets VERCEL_ENV itself. A "production" deployment is either the live site (APP_ENV=production) or the
  // staging project, whose own Production Branch is `staging` (APP_ENV=staging). Never "development".
  if (env.VERCEL_ENV === "production") {
    if (appEnv && appEnv !== "production" && appEnv !== "staging") {
      problems.push('APP_ENV must be production or staging on a Vercel production deployment');
    }
    if (appUrl && !appUrl.startsWith("https://")) problems.push("NEXT_PUBLIC_APP_URL must use https on a production deployment");
  } else if (env.VERCEL_ENV && appEnv === "production") {
    problems.push(`APP_ENV is "production" but this is a ${env.VERCEL_ENV} deployment; use APP_ENV=staging for previews`);
  }
  return problems;
}

export function assertProductionEnv(env: Env = process.env): void {
  const problems = productionEnvProblems(env);
  if (problems.length) throw new Error(`Refusing to start: ${problems.join("; ")}.`);
}

/** "abcd1234" from https://abcd1234.supabase.co, or null when the URL isn't a hosted Supabase project. */
export function supabaseProjectRef(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const m = new URL(url).hostname.match(/^([a-z0-9]+)\.supabase\.(?:co|in|net)$/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function isLocalSupabase(url: string | undefined): boolean {
  try {
    const h = new URL(url ?? "").hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1";
  } catch {
    return false;
  }
}

/**
 * The scripts write through DATABASE_URL, a different variable from the Supabase URL, so it must agree with it:
 * a local Supabase needs a local database, and a hosted one needs the declared dev project's ref in the host
 * (db.<ref>.supabase.co) or the pooler user name (postgres.<ref>). Anything unparseable fails closed.
 */
function databaseUrlProblems(env: Env): string[] {
  const raw = env.DATABASE_URL;
  if (!raw) return ["DATABASE_URL is not set"];
  let host: string;
  let user: string;
  try {
    const u = new URL(raw);
    host = u.hostname.toLowerCase();
    user = decodeURIComponent(u.username).toLowerCase();
  } catch {
    return ["DATABASE_URL could not be parsed"];
  }
  const localDb = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  if (isLocalSupabase(env.NEXT_PUBLIC_SUPABASE_URL)) {
    return localDb ? [] : ["NEXT_PUBLIC_SUPABASE_URL is local but DATABASE_URL is not"];
  }
  const declared = env.DEV_SUPABASE_PROJECT_REF?.trim().toLowerCase();
  if (!declared) return []; // reported separately
  if (localDb) return ["DATABASE_URL is local but NEXT_PUBLIC_SUPABASE_URL is a hosted project"];
  const matches = host === `db.${declared}.supabase.co` || user === `postgres.${declared}`;
  return matches ? [] : [`DATABASE_URL does not point at the declared dev project "${declared}"`];
}

/**
 * Guard for scripts and tests that write to or delete from the database (seed, storage setup,
 * integration and E2E tests). `APP_ENV=development` alone is only a string anyone can get wrong, so it
 * must ALSO be the Supabase project the developer declared as their dev project (DEV_SUPABASE_PROJECT_REF).
 * A local Supabase stack (localhost) is always allowed.
 */
export function devProjectProblems(env: Env): string[] {
  const problems: string[] = [];
  if ((env.APP_ENV ?? "development") !== "development") problems.push(`APP_ENV is "${env.APP_ENV}", not "development"`);
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  problems.push(...databaseUrlProblems(env));
  if (isLocalSupabase(url)) return problems;
  const ref = supabaseProjectRef(url);
  const declared = env.DEV_SUPABASE_PROJECT_REF?.trim();
  if (!declared) {
    problems.push("DEV_SUPABASE_PROJECT_REF is not set (add the dev project's ref to .env.local; see .env.example)");
  } else if (!ref) {
    problems.push("NEXT_PUBLIC_SUPABASE_URL is not a recognised Supabase project URL");
  } else if (ref !== declared) {
    problems.push(`NEXT_PUBLIC_SUPABASE_URL points at project "${ref}", which is not the declared dev project "${declared}"`);
  }
  return problems;
}

export function assertDevProject(env: Env = process.env, what = "This script"): void {
  const problems = devProjectProblems(env);
  if (problems.length) throw new Error(`${what} only runs against the dev project. Refusing: ${problems.join("; ")}.`);
}
