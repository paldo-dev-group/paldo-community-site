import { createClient } from "@supabase/supabase-js";

// SERVER ONLY. Uses the secret key; never import this from a client component.
let cached: ReturnType<typeof createClient> | undefined;

export function createSupabaseAdminClient() {
  if (!cached) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error("Supabase admin credentials are not configured");
    cached = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return cached;
}
