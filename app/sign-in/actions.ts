"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const providerSchema = z.enum(["google", "github"]);

export async function signInWithProvider(formData: FormData) {
  const provider = providerSchema.safeParse(formData.get("provider"));
  if (!provider.success) redirect("/sign-in?error=invalid_provider");

  const next = safeNextPath(formData.get("next"), "/");

  // Build the callback from the configured app URL, falling back to the request origin.
  const origin =
    process.env.NEXT_PUBLIC_APP_URL ?? `https://${(await headers()).get("host")}`;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: provider.data,
    options: { redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
  });

  if (error || !data.url) redirect("/sign-in?error=auth_failed");
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}
