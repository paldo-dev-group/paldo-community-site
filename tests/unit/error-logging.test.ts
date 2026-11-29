import { describe, expect, it, vi } from "vitest";
import { describeError, onRequestError } from "@/instrumentation";

describe("describeError", () => {
  it("keeps the name, a short message and the digest", () => {
    const e = Object.assign(new Error("boom ".repeat(100)), { digest: "abc123" });
    const d = describeError(e);
    expect(d.name).toBe("Error");
    expect(d.digest).toBe("abc123");
    expect(d.message.length).toBeLessThanOrEqual(200);
  });

  it("withholds database error messages, which can contain member data in query parameters", () => {
    const e = new Error('Failed query: update "profiles" set "bio" = $1 where id = $2\nparams: my private bio,1234');
    expect(describeError(e).message).toBe("(database error: message withheld)");
    const named = Object.assign(new Error("anything"), { name: "DrizzleQueryError" });
    expect(describeError(named).message).toBe("(database error: message withheld)");
  });

  it("in production keeps only the name and digest: messages can echo emails or usernames", () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const e = Object.assign(new Error("duplicate key for jane@example.com"), { digest: "d1" });
      const d = describeError(e);
      expect(d.message).toBe("(message withheld in production)");
      expect(JSON.stringify(d)).not.toContain("jane@example.com");
      expect(d.digest).toBe("d1");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("copes with things that are not errors", () => {
    expect(describeError(null)).toMatchObject({ name: "Error", message: "" });
    expect(describeError("just a string")).toMatchObject({ name: "Error", message: "" });
  });
});

describe("onRequestError", () => {
  it("logs one JSON line without query strings, headers or cookies", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await onRequestError(
      new Error("kaput"),
      { path: "/events/x?token=SECRET&email=a@b.c", method: "GET", headers: { cookie: "sb=SECRET", authorization: "Bearer SECRET" } },
      { routerKind: "App Router", routePath: "/events/[slug]", routeType: "render", renderSource: "react-server-components", revalidateReason: undefined },
    );
    expect(log).toHaveBeenCalledOnce();
    const line = String(log.mock.calls[0][0]);
    expect(line).not.toContain("SECRET");
    expect(line).not.toContain("a@b.c");
    expect(JSON.parse(line)).toMatchObject({ level: "error", event: "request_error", method: "GET", path: "/events/x", routePath: "/events/[slug]" });
    log.mockRestore();
  });
});
