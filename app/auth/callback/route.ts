import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// OAuth redirect target. Exchanges the one-time code for a session cookie.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"), "/");

  if (!code) return NextResponse.redirect(`${origin}/sign-in?error=missing_code`);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(`${origin}/sign-in?error=auth_failed`);

  // New users have no profile yet: /onboarding creates it, then continues to `next`.
  return NextResponse.redirect(`${origin}/onboarding?next=${encodeURIComponent(next)}`);
}
