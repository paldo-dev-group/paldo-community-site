-- profiles.id mirrors the Supabase auth user id; deleting the auth user removes the profile.
ALTER TABLE "public"."profiles"
  ADD CONSTRAINT "profiles_id_auth_users_fk"
  FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;
--> statement-breakpoint

-- Defense in depth for the deny-all model (plan §12.1): RLS is enabled on every
-- table with no policies, and the public API roles also get no table privileges.
-- The server connects with a privileged role through Drizzle, never via the public key.
REVOKE ALL ON ALL TABLES IN SCHEMA "public" FROM "anon", "authenticated";
--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA "public" FROM "anon", "authenticated";
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA "public" REVOKE ALL ON TABLES FROM "anon", "authenticated";
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "anon", "authenticated";
