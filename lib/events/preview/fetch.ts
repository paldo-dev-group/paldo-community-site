import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { isBlockedAddress } from "./address";

// The only place in the app that fetches a URL a member typed. Rules (CLAUDE.md): https and port 443 only, every
// resolved address must be public, we connect to the address we checked (no second lookup), at most 3 redirects
// each checked again, 5 s overall, 512 KB, HTML only, no cookies.

export const LIMITS = { redirects: 3, timeoutMs: 5000, maxBytes: 512 * 1024 } as const;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = /^image\/(jpeg|png|webp)\b/i;
const HTML_TYPES = /^(text\/html|application\/xhtml\+xml)\b/i;
const USER_AGENT = "PaldoLinkPreview/1.0";

export type FetchFailure = "blocked" | "unreachable" | "not_html" | "too_large" | "too_many_redirects" | "bad_status";
export type BytesFailure = Exclude<FetchFailure, "not_html"> | "wrong_type";
export type ByteRules = { accept: string; types: RegExp; maxBytes: number };

type Reply = { status: number; location?: string; contentType?: string; body: AsyncIterable<Uint8Array> };
export type FetchDeps = {
  resolve(host: string): Promise<string[]>;
  request(opts: { url: URL; address: string; signal: AbortSignal; accept: string }): Promise<Reply>;
};

export type FetchResult = { ok: true; html: string; finalUrl: string } | { ok: false; reason: FetchFailure };
export type BytesResult =
  | { ok: true; bytes: Uint8Array; contentType: string; finalUrl: string }
  | { ok: false; reason: BytesFailure };

export const defaultDeps: FetchDeps = {
  async resolve(host) {
    const found = await lookup(host, { all: true });
    return found.map((f) => f.address);
  },
  request({ url, address, signal, accept }) {
    return new Promise<Reply>((resolve, reject) => {
      const req = httpsRequest(
        {
          host: url.hostname,
          port: 443,
          path: `${url.pathname}${url.search}`,
          method: "GET",
          servername: url.hostname,
          agent: false,
          signal,
          headers: { "user-agent": USER_AGENT, accept, "accept-encoding": "identity" },
          // Connect to the address we already checked instead of looking the name up again.
          lookup: (_host, options, cb) => {
            const family = isIP(address);
            if ((options as { all?: boolean }).all) {
              (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address, family }]);
            } else {
              cb(null, address, family);
            }
          },
        },
        (res) => {
          const header = (name: string) => {
            const v = res.headers[name];
            return Array.isArray(v) ? v[0] : v;
          };
          resolve({
            status: res.statusCode ?? 0,
            location: header("location"),
            contentType: header("content-type"),
            body: res,
          });
        },
      );
      req.on("error", reject);
      req.end();
    });
  },
};

/** Rejects as soon as `signal` aborts, whatever `p` is doing. */
function until<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error("aborted"));
    if (signal.aborted) return onAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(
      (v) => { signal.removeEventListener("abort", onAbort); resolve(v); },
      (e) => { signal.removeEventListener("abort", onAbort); reject(e); },
    );
  });
}

/** Fetches a public https URL under the rules above and returns the raw bytes. Pages and images share this one path. */
export async function fetchBytes(startUrl: string, rules: ByteRules, deps: FetchDeps = defaultDeps): Promise<BytesResult> {
  const overall = new AbortController();
  const timer = setTimeout(() => overall.abort(), LIMITS.timeoutMs);
  try {
    let current: URL;
    try {
      current = new URL(startUrl);
    } catch {
      return { ok: false, reason: "unreachable" };
    }

    for (let hop = 0; hop <= LIMITS.redirects; hop++) {
      const bare = current.hostname.replace(/^\[|\]$/g, "");
      if (
        current.protocol !== "https:" || current.port !== "" || current.username || current.password ||
        isIP(bare) !== 0
      ) {
        return { ok: false, reason: "blocked" };
      }

      let addresses: string[];
      try {
        addresses = await until(deps.resolve(current.hostname), overall.signal);
      } catch {
        return { ok: false, reason: "unreachable" };
      }
      if (addresses.length === 0 || addresses.some(isBlockedAddress)) return { ok: false, reason: "blocked" };

      // One controller per hop, so finishing a hop closes its socket without ending the whole call.
      const hopAbort = new AbortController();
      const stop = () => hopAbort.abort();
      overall.signal.addEventListener("abort", stop, { once: true });
      try {
        let reply: Reply;
        try {
          reply = await until(deps.request({ url: current, address: addresses[0], signal: hopAbort.signal, accept: rules.accept }), overall.signal);
        } catch {
          return { ok: false, reason: "unreachable" };
        }

        if (reply.status >= 300 && reply.status < 400 && reply.location) {
          if (hop === LIMITS.redirects) return { ok: false, reason: "too_many_redirects" };
          try {
            current = new URL(reply.location, current);
          } catch {
            return { ok: false, reason: "unreachable" };
          }
          continue;
        }
        if (reply.status !== 200) return { ok: false, reason: "bad_status" };
        if (!rules.types.test(reply.contentType ?? "")) return { ok: false, reason: "wrong_type" };

        const parts: Uint8Array[] = [];
        let size = 0;
        const it = reply.body[Symbol.asyncIterator]();
        try {
          for (;;) {
            const next = await until(it.next(), overall.signal);
            if (next.done) break;
            size += next.value.byteLength;
            if (size > rules.maxBytes) return { ok: false, reason: "too_large" };
            parts.push(next.value);
          }
        } catch {
          return { ok: false, reason: "unreachable" };
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const p of parts) {
          bytes.set(p, offset);
          offset += p.byteLength;
        }
        return { ok: true, bytes, contentType: reply.contentType ?? "", finalUrl: current.toString() };
      } finally {
        overall.signal.removeEventListener("abort", stop);
        hopAbort.abort();
      }
    }
    return { ok: false, reason: "too_many_redirects" };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchHtml(startUrl: string, deps: FetchDeps = defaultDeps): Promise<FetchResult> {
  const r = await fetchBytes(
    startUrl,
    { accept: "text/html,application/xhtml+xml", types: HTML_TYPES, maxBytes: LIMITS.maxBytes },
    deps,
  );
  if (r.ok) return { ok: true, html: new TextDecoder("utf-8").decode(r.bytes), finalUrl: r.finalUrl };
  return { ok: false, reason: r.reason === "wrong_type" ? "not_html" : r.reason };
}
