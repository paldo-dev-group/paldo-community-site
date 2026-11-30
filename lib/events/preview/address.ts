import { isIP } from "node:net";

// Anything that is not a public unicast address is refused, so a link can't point our server at internal
// services (private networks, loopback, cloud metadata). Strings that are not valid IPs are refused too.

function ipv4Blocked(a: number, b: number, c = 0): boolean {
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, includes the cloud metadata address
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) || // IETF protocol assignments and documentation
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    (a === 198 && b === 51 && c === 100) || // documentation (TEST-NET-2)
    (a === 203 && b === 0 && c === 113) || // documentation (TEST-NET-3)
    (a === 192 && b === 88 && c === 99) || // deprecated 6to4 relay anycast
    a >= 224 // multicast, reserved, broadcast
  );
}

function parseV4(ip: string): number[] {
  return ip.split(".").map(Number);
}

/** Expands an IPv6 address into eight 16-bit groups. Input must already be a valid IPv6 string. */
function expandV6(ip: string): number[] {
  let addr = ip.toLowerCase();
  const zone = addr.indexOf("%");
  if (zone !== -1) addr = addr.slice(0, zone);

  // A trailing dotted IPv4 part counts as two groups.
  const lastColon = addr.lastIndexOf(":");
  const tail = addr.slice(lastColon + 1);
  if (tail.includes(".")) {
    const [a, b, c, d] = parseV4(tail);
    addr = `${addr.slice(0, lastColon + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }

  const [head, rest] = addr.split("::");
  const headParts = head ? head.split(":") : [];
  const restParts = rest === undefined ? [] : rest ? rest.split(":") : [];
  const missing = 8 - headParts.length - restParts.length;
  const groups = rest === undefined ? headParts : [...headParts, ...Array(missing).fill("0"), ...restParts];
  return groups.map((g) => parseInt(g, 16));
}

export function isBlockedAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) {
    const [a, b, c] = parseV4(ip);
    return ipv4Blocked(a, b, c);
  }
  if (kind === 6) {
    const g = expandV6(ip);
    if (g.length !== 8 || g.some((n) => Number.isNaN(n))) return true;
    if (g.every((n) => n === 0)) return true; // ::
    if (g.slice(0, 7).every((n) => n === 0) && g[7] === 1) return true; // ::1
    if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((g[0] & 0xff00) === 0xff00) return true; // multicast
    const embedded = (hi: number, lo: number) => ipv4Blocked(hi >> 8, hi & 0xff, lo >> 8);
    // IPv4-mapped (::ffff:a.b.c.d) and NAT64 (64:ff9b::a.b.c.d): judge the embedded IPv4 address.
    const mapped = g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff;
    const nat64 = g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((n) => n === 0);
    if (mapped || nat64) return embedded(g[6], g[7]);
    if (g[0] === 0x2002) return embedded(g[1], g[2]); // 6to4 embeds an IPv4 address
    if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo tunnels
    if (g.slice(0, 4).every((n) => n === 0) && g[4] === 0xffff && g[5] === 0) return embedded(g[6], g[7]); // SIIT
    if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return true; // local-use NAT64
    if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
    if (g[0] === 0x3fff && (g[1] & 0xf000) === 0) return true; // documentation
    // Default deny: only global unicast (2000::/3) can be public. This also covers IPv4-compatible (::a.b.c.d).
    return (g[0] & 0xe000) !== 0x2000;
  }
  return true;
}
