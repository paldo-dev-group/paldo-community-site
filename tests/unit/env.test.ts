import { describe, expect, it } from "vitest";
import { slidingEstimate } from "@/lib/rate-limit/estimate";
import { assertDevProject, assertProductionEnv, devProjectProblems, productionEnvProblems, supabaseProjectRef } from "@/lib/env";

const prod = {
  NODE_ENV: "production",
  APP_ENV: "production",
  NEXT_PUBLIC_APP_URL: "https://events.example.org",
  NEXT_PUBLIC_SUPABASE_URL: "https://prodref.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pk",
  SUPABASE_SECRET_KEY: "sk",
  DATABASE_URL: "postgresql://x",
};

describe("productionEnvProblems", () => {
  it("accepts a complete production environment", () => {
    expect(productionEnvProblems(prod)).toEqual([]);
    expect(() => assertProductionEnv(prod)).not.toThrow();
  });

  it("does not apply outside production (dev and test servers)", () => {
    expect(productionEnvProblems({ NODE_ENV: "development" })).toEqual([]);
    expect(productionEnvProblems({})).toEqual([]);
  });

  it("names every missing variable", () => {
    const p = productionEnvProblems({ NODE_ENV: "production" });
    for (const name of ["APP_ENV", "NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "DATABASE_URL"]) {
      expect(p).toContain(`${name} is not set`);
    }
    expect(() => assertProductionEnv({ NODE_ENV: "production" })).toThrow(/Refusing to start/);
  });

  it("treats blank values as missing and rejects unknown APP_ENV or a bad URL", () => {
    expect(productionEnvProblems({ ...prod, DATABASE_URL: "  " })).toContain("DATABASE_URL is not set");
    expect(productionEnvProblems({ ...prod, APP_ENV: "prod" }).join()).toMatch(/APP_ENV must be one of/);
    expect(productionEnvProblems({ ...prod, NEXT_PUBLIC_APP_URL: "not a url" })).toContain("NEXT_PUBLIC_APP_URL is not a valid URL");
  });

  it("a Vercel production deployment must be APP_ENV=production or staging (the staging project's own production), never development", () => {
    expect(productionEnvProblems({ ...prod, VERCEL_ENV: "production", APP_ENV: "development" }).join()).toMatch(/production or staging/);
    expect(productionEnvProblems({ ...prod, VERCEL_ENV: "production", APP_ENV: undefined }).join()).toMatch(/APP_ENV is not set/);
    expect(productionEnvProblems({ ...prod, VERCEL_ENV: "production", APP_ENV: "staging" })).toEqual([]);
    expect(productionEnvProblems({ ...prod, VERCEL_ENV: "production", NEXT_PUBLIC_APP_URL: "http://events.example.org" }).join()).toMatch(/https/);
    expect(productionEnvProblems({ ...prod, VERCEL_ENV: "preview", APP_ENV: "staging", NEXT_PUBLIC_APP_URL: "http://x.test" })).toEqual([]);
    // a preview deployment must not be configured as production (it would run with production settings)
    expect(productionEnvProblems({ ...prod, VERCEL_ENV: "preview" }).join()).toMatch(/preview deployment/);
  });
});

describe("dev project guard", () => {
  const dev = {
    APP_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "https://devref.supabase.co", DEV_SUPABASE_PROJECT_REF: "devref",
    DATABASE_URL: "postgresql://postgres.devref:pw@aws-0-x.pooler.supabase.com:5432/postgres",
  };

  it("reads the project ref from a Supabase URL", () => {
    expect(supabaseProjectRef("https://abcd1234.supabase.co")).toBe("abcd1234");
    expect(supabaseProjectRef("https://abcd1234.supabase.co/rest/v1")).toBe("abcd1234");
    expect(supabaseProjectRef("https://example.com")).toBeNull();
    expect(supabaseProjectRef("nonsense")).toBeNull();
    expect(supabaseProjectRef(undefined)).toBeNull();
  });

  it("allows the declared dev project", () => {
    expect(devProjectProblems(dev)).toEqual([]);
    expect(devProjectProblems({ ...dev, APP_ENV: undefined })).toEqual([]);
    expect(() => assertDevProject(dev)).not.toThrow();
  });

  it("refuses when APP_ENV says anything else, even for the dev project", () => {
    expect(devProjectProblems({ ...dev, APP_ENV: "production" }).join()).toMatch(/not "development"/);
  });

  it("refuses a project that is not the declared dev project (production URL with APP_ENV left at development)", () => {
    const p = devProjectProblems({ ...dev, NEXT_PUBLIC_SUPABASE_URL: "https://prodref.supabase.co" });
    expect(p.join()).toMatch(/"prodref".*not the declared dev project "devref"/);
    expect(() => assertDevProject({ ...dev, NEXT_PUBLIC_SUPABASE_URL: "https://prodref.supabase.co" }, "Seeding")).toThrow(/Seeding only runs against the dev project/);
  });

  it("refuses when no dev project is declared, or the URL is not a Supabase project", () => {
    expect(devProjectProblems({ ...dev, DEV_SUPABASE_PROJECT_REF: undefined }).join()).toMatch(/DEV_SUPABASE_PROJECT_REF is not set/);
    expect(devProjectProblems({ ...dev, NEXT_PUBLIC_SUPABASE_URL: "https://example.com" }).join()).toMatch(/not a recognised Supabase project URL/);
  });

  it("allows a local Supabase stack with a local database", () => {
    const local = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
    expect(devProjectProblems({ APP_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", DATABASE_URL: local })).toEqual([]);
    expect(devProjectProblems({ APP_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321", DATABASE_URL: local })).toEqual([]);
  });

  it("checks DATABASE_URL too: a production database behind a dev Supabase URL is refused", () => {
    const prodDb = "postgresql://postgres.prodref:pw@aws-0-x.pooler.supabase.com:6543/postgres";
    expect(devProjectProblems({ ...dev, DATABASE_URL: prodDb }).join()).toMatch(/DATABASE_URL does not point at the declared dev project/);
    expect(devProjectProblems({ ...dev, DATABASE_URL: "postgresql://postgres:pw@db.devref.supabase.co:5432/postgres" })).toEqual([]);
    expect(devProjectProblems({ ...dev, DATABASE_URL: undefined }).join()).toMatch(/DATABASE_URL is not set/);
    expect(devProjectProblems({ ...dev, DATABASE_URL: "not a url" }).join()).toMatch(/could not be parsed/);
    expect(devProjectProblems({ ...dev, DATABASE_URL: "postgresql://u:p@localhost:5432/x" }).join()).toMatch(/DATABASE_URL is local/);
    expect(devProjectProblems({ APP_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", DATABASE_URL: prodDb }).join()).toMatch(/is local but DATABASE_URL is not/);
  });
});

describe("slidingEstimate", () => {
  it("weights the previous window by how much of it is still inside the last window", () => {
    expect(slidingEstimate(10, 0, 0)).toBe(10); // just after a boundary: the whole previous window still counts
    expect(slidingEstimate(10, 0, 0.5)).toBe(5);
    expect(slidingEstimate(10, 0, 1)).toBe(0);
    expect(slidingEstimate(10, 4, 0.75)).toBe(6.5);
  });
  it("clamps nonsense fractions", () => {
    expect(slidingEstimate(10, 1, -3)).toBe(11);
    expect(slidingEstimate(10, 1, 9)).toBe(1);
  });
});
