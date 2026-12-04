import { describe, expect, it } from "vitest";
import { escapeLike } from "@/lib/profiles/directory";
import { PROFESSION_LABEL, PROFESSION_OPTIONS, parseProfileEdit } from "@/lib/validation/profile";

const base = { displayName: "Jane Dev", headline: "", bio: "", location: "", skills: "", openTo: [], visibility: "members" };

describe("profile edit: role and directory listing", () => {
  it("offers the design's six roles plus Other, with labels", () => {
    expect(PROFESSION_OPTIONS).toEqual(["developer", "designer", "data_engineer", "cybersecurity", "devops", "cloud_engineer", "other"]);
    expect(PROFESSION_LABEL.data_engineer).toBe("Data Engineer");
    expect(PROFESSION_LABEL.devops).toBe("DevOps");
  });

  it("keeps a known role and turns anything else into 'not set'", () => {
    const ok = parseProfileEdit({ ...base, profession: "designer", listedInDirectory: "on" });
    expect(ok.ok && ok.data.profession).toBe("designer");
    for (const bad of ["", "admin", "Designer", null, undefined, ["developer"]]) {
      const r = parseProfileEdit({ ...base, profession: bad, listedInDirectory: "on" });
      expect(r.ok && r.data.profession).toBeNull();
    }
  });

  it("reads the directory checkbox: ticked is listed, missing is hidden", () => {
    const on = parseProfileEdit({ ...base, listedInDirectory: "on" });
    const off = parseProfileEdit({ ...base, listedInDirectory: null });
    expect(on.ok && on.data.listedInDirectory).toBe(true);
    expect(off.ok && off.data.listedInDirectory).toBe(false);
  });
});

describe("directory search", () => {
  it("escapes LIKE wildcards so they match literally", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
    expect(escapeLike("plain")).toBe("plain");
  });
});
