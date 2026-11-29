import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { onboardingSchema, suggestUsername, usernameSchema } from "@/lib/validation/profile";

describe("safeNextPath", () => {
  it("allows same-site relative paths", () => {
    expect(safeNextPath("/events/foo?x=1")).toBe("/events/foo?x=1");
    expect(safeNextPath("/")).toBe("/");
  });

  it.each([
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "events",
    "/ok\nSet-Cookie: x=1",
  ])("rejects %j", (value) => {
    expect(safeNextPath(value, "/home")).toBe("/home");
  });

  it("rejects non-strings", () => {
    expect(safeNextPath(null, "/home")).toBe("/home");
    expect(safeNextPath(undefined, "/home")).toBe("/home");
    expect(safeNextPath(["/a"], "/home")).toBe("/home");
  });
});

describe("usernameSchema", () => {
  it("normalizes case and accepts valid names", () => {
    expect(usernameSchema.parse("  Juan-Dev1 ")).toBe("juan-dev1");
  });

  it.each(["ab", "a".repeat(31), "has space", "under_score", "-lead", "trail-", "émile"])(
    "rejects %j",
    (value) => {
      expect(usernameSchema.safeParse(value).success).toBe(false);
    },
  );

  it.each(["admin", "paldo", "events", "sign-in", "Moderator"])(
    "rejects reserved name %j",
    (value) => {
      expect(usernameSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("onboardingSchema", () => {
  const base = { displayName: "Juan Dela Cruz", username: "juan", acceptGuidelines: "on" };

  it("accepts a valid submission", () => {
    expect(onboardingSchema.safeParse(base).success).toBe(true);
  });

  it("requires accepting the guidelines", () => {
    expect(onboardingSchema.safeParse({ ...base, acceptGuidelines: undefined }).success).toBe(false);
  });

  it("requires a display name within 60 chars", () => {
    expect(onboardingSchema.safeParse({ ...base, displayName: "  " }).success).toBe(false);
    expect(onboardingSchema.safeParse({ ...base, displayName: "x".repeat(61) }).success).toBe(false);
  });

  it("reserves the placeholder name and username prefix of deleted accounts", () => {
    expect(onboardingSchema.safeParse({ ...base, displayName: " Deleted  Member".replace("  ", " ") }).success).toBe(false);
    expect(onboardingSchema.safeParse({ ...base, username: "deleted-abc123def456" }).success).toBe(false);
    expect(onboardingSchema.safeParse({ ...base, username: "deleted" }).success).toBe(true);
  });

  it("cleans hidden characters out of the display name, and rejects a name that is only hidden characters", () => {
    const r = onboardingSchema.safeParse({ ...base, displayName: "Ju\u200Ban \u202Edela\u0000 Cruz" });
    expect(r.success && r.data.displayName).toBe("Juan dela Cruz");
    expect(onboardingSchema.safeParse({ ...base, displayName: "\u200B\u200B\u202E" }).success).toBe(false);
  });
});

describe("suggestUsername", () => {
  it("derives a valid suggestion from handles and emails", () => {
    expect(suggestUsername("Juan.Dela_Cruz@gmail.com")).toBe("juan-dela-cruz");
    expect(suggestUsername("octocat")).toBe("octocat");
  });

  it("returns empty when nothing usable", () => {
    expect(suggestUsername("a@x.com")).toBe("");
    expect(suggestUsername(undefined)).toBe("");
  });
});
