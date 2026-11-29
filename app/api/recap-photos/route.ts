import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { MAX_RECAP_BYTES } from "@/lib/media/recap";
import { addRecapPhoto } from "@/lib/recaps/service";

// One photo per request. This is a route handler (not a Server Action) so the size limit
// applies only here, and so sign-in, origin and size are all checked before the body is parsed.
const MAX_BODY = MAX_RECAP_BYTES + 512 * 1024; // the photo plus multipart overhead
const fields = z.object({ postId: z.uuid(), alt: z.string().max(1000).optional() });

const STATUS: Record<string, number> = {
  forbidden: 403, not_found: 404, not_open: 409, limit: 409, invalid: 400,
  rate_limited: 429, too_large: 413, empty: 400, bad_type: 415, too_small: 422, unreadable: 422, storage_failed: 502,
};

function fail(error: string, status?: number) {
  return NextResponse.json({ ok: false, error }, { status: status ?? STATUS[error] ?? 400 });
}

/** The Origin header must match the site's own address. `Origin: null` and malformed values are refused, not crashed on. */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const configured = process.env.NEXT_PUBLIC_APP_URL;
    const expected = configured ? new URL(configured).host : req.headers.get("host");
    return new URL(origin).host === expected;
  } catch {
    return false;
  }
}

/** Reads the body but gives up as soon as it passes the limit, whatever Content-Length claimed. */
async function readLimited(req: Request, limit: number): Promise<Buffer | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) return null;
  if (!req.body) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = req.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function POST(req: Request) {
  // Same-origin only (cookies are SameSite=Lax already; this is a second, explicit check).
  // Compared with the configured site address when set, so a proxy's Host header isn't trusted.
  if (!sameOrigin(req)) return fail("forbidden", 403);

  const actor = await getCurrentProfile();
  if (!actor) return fail("unauthorized", 401);

  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) return fail("invalid", 415);
  const raw = await readLimited(req, MAX_BODY);
  if (!raw) return fail("too_large");

  let form: FormData;
  try {
    // A view over the same bytes, not a copy (Buffer.concat always allocates a plain ArrayBuffer).
    const bytes = new Uint8Array(raw.buffer as ArrayBuffer, raw.byteOffset, raw.byteLength);
    form = await new Response(bytes, { headers: { "content-type": type } }).formData();
  } catch {
    return fail("invalid");
  }
  const parsed = fields.safeParse({ postId: form.get("postId"), alt: typeof form.get("alt") === "string" ? form.get("alt") : undefined });
  const file = form.get("file");
  if (!parsed.success || !(file instanceof File)) return fail("invalid");

  const r = await addRecapPhoto(actor, parsed.data.postId, Buffer.from(await file.arrayBuffer()), parsed.data.alt ?? null);
  if (!r.ok) return fail(r.error);
  return NextResponse.json({ ok: true, photoId: r.photoId });
}
