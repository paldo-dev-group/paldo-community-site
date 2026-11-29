/**
 * Only allow same-site relative redirect targets (prevents open redirects).
 * Accepts "/path?x=y", rejects "//host", "/\\host", absolute URLs, and non-strings.
 */
export function safeNextPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(value)) return fallback;
  return value;
}
