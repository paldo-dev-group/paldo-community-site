import { describe, expect, it } from "vitest";
import { detectPlatform, parseSocialLink } from "@/lib/profiles/social";

describe("detectPlatform", () => {
  it.each([
    ["github.com", "github"], ["www.github.com", "github"], ["GitHub.com", "github"],
    ["twitter.com", "x"], ["x.com", "x"], ["youtu.be", "youtube"], ["fb.com", "facebook"],
    ["bsky.app", "bluesky"], ["dev.to", "devto"], ["discord.gg", "discord"],
    ["me.medium.com", "medium"], ["medium.com", "medium"], ["jane.hashnode.dev", "hashnode"], ["hashnode.com", "hashnode"],
  ])("%s -> %s", (host, expected) => expect(detectPlatform(host)).toBe(expected));

  it.each([
    "github.com.evil.example", "evilgithub.com", "notgithub.com", "github.com-login.net",
    "medium.com.evil.io", "hashnode.dev", "evil-hashnode.dev", "example.com", "x.com.evil.example",
  ])("%s is just a website", (host) => expect(detectPlatform(host)).toBe("website"));
});

describe("parseSocialLink", () => {
  it("accepts and normalizes links, assuming https for bare hosts", () => {
    const a = parseSocialLink("https://github.com/jane");
    expect(a).toMatchObject({ ok: true, platform: "github", url: "https://github.com/jane" });
    const b = parseSocialLink("  github.com/jane#readme ");
    expect(b).toMatchObject({ ok: true, platform: "github", url: "https://github.com/jane" });
  });

  it("detects the spoofed host as a website", () => {
    expect(parseSocialLink("https://github.com.evil.example/jane")).toMatchObject({ ok: true, platform: "website" });
  });

  it.each([
    "http://github.com/jane", "javascript:alert(1)", "data:text/html,hi", "ftp://x.com/a",
    "https://user:pw@github.com/a", "https://github.com:8443/a", "https://localhost/a",
    "https://127.0.0.1/a", "https://[::1]/a", "https://nodot/a", "not a url", "", "   ",
    "https://git hub.com/a", "https://github.com/‮evil", "https://github.com/" + "a".repeat(300),
  ])("rejects %j", (input) => expect(parseSocialLink(input).ok).toBe(false));

  it("produces the same dedupe key for equivalent links", () => {
    const k = (u: string) => { const r = parseSocialLink(u); return r.ok ? r.dedupeKey : null; };
    expect(k("https://www.github.com/Jane/")).toBe(k("github.com/jane"));
    expect(k("github.com/jane")).not.toBe(k("github.com/john"));
  });
});
