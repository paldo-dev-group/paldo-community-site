"use server";

import { redirect } from "next/navigation";
import { deleteOwnAccount } from "@/lib/accounts/service";
import { requireProfileOrSuspended } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function deleteAccountAction(fd: FormData): Promise<void> {
  const profile = await requireProfileOrSuspended();
  const typed = String(fd.get("confirm") ?? "").trim().replace(/^@/, "").toLowerCase();
  if (typed !== profile.username) redirect("/settings/account?msg=error:confirm_mismatch");

  const r = await deleteOwnAccount(profile);
  if (!r.ok) redirect(`/settings/account?msg=${encodeURIComponent(`error:${r.error}`)}`);

  // The sign-in account is already gone; clearing the browser's cookies is best effort.
  try {
    await (await createSupabaseServerClient()).auth.signOut();
  } catch {
    /* nothing left to sign out of */
  }
  redirect("/goodbye");
}
