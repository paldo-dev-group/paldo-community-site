import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { RECAP_BUCKET } from "@/lib/media/recap";
import { getServablePhoto } from "@/lib/recaps/queries";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const SIGNED_URL_SECONDS = 60; // long enough for the browser to follow the redirect, no longer

/**
 * Recap photos live in a private bucket. Every view comes through here: signed-in members only,
 * the photo must still be visible, and the redirect target expires almost immediately, so a hidden or
 * deleted photo stops being served as soon as the database says so.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/recap-photos/[id]">) {
  const { id } = await ctx.params;
  const idOk = z.uuid().safeParse(id);
  const size = new URL(req.url).searchParams.get("size") === "large" ? "large" : "thumb";
  const viewer = await getCurrentProfile();
  const noStore = { "Cache-Control": "private, no-store" };
  if (!viewer) return new NextResponse("Sign in to view photos", { status: 401, headers: noStore });
  if (!idOk.success) return new NextResponse("Not found", { status: 404, headers: noStore });

  const photo = await getServablePhoto(idOk.data, viewer);
  if (!photo) return new NextResponse("Not found", { status: 404, headers: noStore });

  const { data, error } = await createSupabaseAdminClient().storage
    .from(RECAP_BUCKET).createSignedUrl(size === "large" ? photo.storagePath : photo.thumbPath, SIGNED_URL_SECONDS);
  if (error || !data?.signedUrl) return new NextResponse("Not found", { status: 404, headers: noStore });
  return NextResponse.redirect(data.signedUrl, { status: 302, headers: noStore });
}
