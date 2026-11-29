import type { Instrumentation } from "next";
import { assertProductionEnv } from "@/lib/env";

/** Runs once when the server starts. A production server with missing or inconsistent settings must not start. */
export function register() {
  assertProductionEnv();
}

/**
 * Server error tracking without a third-party service: one structured log line per failed request.
 * The hosting platform's log search (e.g. Vercel Logs) is the viewer. Swap in an error-tracking
 * service here later without touching the rest of the app.
 *
 * Privacy: no headers, cookies, query strings or request bodies are logged. In production error messages
 * are withheld too, because they can echo member data (emails, usernames, database query parameters).
 */
export function describeError(err: unknown): { name: string; message: string; digest?: string } {
  const e = err as { name?: unknown; message?: unknown; digest?: unknown } | null;
  const name = typeof e?.name === "string" ? e.name : "Error";
  const digest = typeof e?.digest === "string" ? e.digest : undefined;
  const raw = typeof e?.message === "string" ? e.message : "";
  const database = /^(Drizzle|Postgres)/.test(name) || /Failed query|params:/i.test(raw);
  // Messages from auth, storage or validation code can echo emails or usernames, so production logs
  // carry the name and digest only. Outside production the (shortened) message helps debugging.
  const message = process.env.NODE_ENV === "production" ? "(message withheld in production)"
    : database ? "(database error: message withheld)" : raw.slice(0, 200);
  return { name, message, digest };
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  console.error(
    JSON.stringify({
      level: "error",
      event: "request_error",
      ...describeError(err),
      method: request.method,
      path: request.path.split("?")[0],
      routePath: context.routePath,
      routeType: context.routeType,
      renderSource: context.renderSource,
    }),
  );
};
