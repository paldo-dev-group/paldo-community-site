# OAuth setup (Google and GitHub)

Sign-in uses Supabase Auth with Google and GitHub. Each environment has its own Supabase project and its own OAuth credentials, so a leaked staging secret can never be used against production.

| Environment | Supabase project | Google OAuth client | GitHub OAuth app |
|---|---|---|---|
| Development | dev project | "Paldo Dev" | "Paldo Dev" |
| Staging | staging project | "Paldo Staging" | "Paldo Staging" |
| Production | production project | "Paldo Production" | "Paldo Production" |

Google clients may live in the **same Google Cloud project**; GitHub apps are always separate. Never share one client or app between environments.

The callback URL is the same shape everywhere. It points at Supabase, **not** at the Paldo site:

```
https://<supabase-project-ref>.supabase.co/auth/v1/callback
```

Find the project ref in Supabase under Project Settings, General (or in the project URL).

Do this once per environment. Keep client IDs and secrets in the Supabase dashboard or a password manager. Never paste them into chat, commit them, or put them in Vercel (the app does not need them; only Supabase does).

---

## 1. Google

### 1a. One-time: the consent screen (shared by all clients in the project)

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select (or create) the Google Cloud project for Paldo.
2. Go to **APIs & Services > OAuth consent screen** (newer console: **Google Auth Platform > Branding / Audience**).
3. Fill in the app name (for example "Paldo Developers Group"), the support email, and a contact email.
4. Audience: **External**.
5. Scopes: only the basics (`openid`, `email`, `profile`). Do not add sensitive scopes.
6. While the app is in **Testing**, only listed test users can sign in. **Before launch, publish the app** (Audience > Publish app) so any member can sign in. With only basic scopes this normally does not require a long verification.

### 1b. Per environment: the client

1. Go to **APIs & Services > Credentials > Create credentials > OAuth client ID** (newer console: **Google Auth Platform > Clients > Create client**).
2. Application type: **Web application**.
3. Name: `Paldo Staging` (or `Paldo Production`).
4. **Authorized JavaScript origins:** leave empty (Supabase handles the browser flow).
5. **Authorized redirect URIs:** add exactly one URI, that environment's Supabase callback:
   `https://<that-environment-project-ref>.supabase.co/auth/v1/callback`
6. Create. Copy the **Client ID** and **Client secret**.
7. In that environment's **Supabase dashboard > Authentication > Sign In / Providers > Google**: turn it on, paste the client ID and secret, save.

---

## 2. GitHub

Repeat for each environment. GitHub allows only one callback URL per app, which is why the apps cannot be shared.

1. Go to **GitHub > Settings > Developer settings > OAuth Apps > New OAuth App**. (If Paldo has a GitHub organisation, create it under the organisation's settings so ownership does not depend on one person.)
2. Application name: `Paldo Staging` (or `Paldo Production`).
3. **Homepage URL:** that environment's site address (for example `https://staging.example.com`).
4. **Authorization callback URL:** that environment's Supabase callback:
   `https://<that-environment-project-ref>.supabase.co/auth/v1/callback`
5. Leave "Enable Device Flow" off. Register the application.
6. On the app page, choose **Generate a new client secret**. Copy the **Client ID** and the **secret** now; the secret is shown once.
7. In that environment's **Supabase dashboard > Authentication > Sign In / Providers > GitHub**: turn it on, paste the client ID and secret, save.

Use a plain OAuth App, not a GitHub App, since Supabase expects the OAuth App flow.

---

## 3. Supabase settings that go with it (each project)

1. **Authentication > Sign In / Providers:**
   - Google and GitHub **on**.
   - Email **sign-up off**.
   - **Allow anonymous sign-ins off.**
2. **Authentication > URL Configuration:**
   - **Site URL:** that environment's site address.
   - **Redirect URLs:** `https://<that site address>/auth/callback**`. The app sends `?next=...` on the callback, and Supabase compares the whole URL including the query string, so an exact entry without the trailing `**` does not match and Supabase falls back to the Site URL (symptom: you land on the home page at `/?code=...`, still signed out). Keep the pattern on your own site's callback path only; never `https://<site>/**` or another host.
   - Development also needs `http://localhost:3000/auth/callback**`; never add localhost to staging or production.

---

## 4. Check it works (per environment)

1. Open the site and click sign in with Google; you should land on `/auth/callback`, then onboarding (first time) or the home page.
2. Do the same with GitHub.
3. Sign out and back in again.

If it fails:

| Symptom | Likely cause |
|---|---|
| `redirect_uri_mismatch` (Google) or "redirect_uri is not associated" (GitHub) | The callback URL in Google/GitHub does not exactly match the Supabase one for that project (check the project ref, `https`, trailing slash). |
| Google: "Access blocked: app has not completed verification" or "not a test user" | Consent screen is still in Testing and your account is not a listed test user. Add it, or publish the app. |
| Signed in but sent back to sign-in with an error | The Site URL or redirect URL in Supabase does not match the address you are on. |
| Works on staging, fails on production | Production Supabase still has the staging client ID/secret, or the production client has the wrong redirect URI. |

## 5. Secret hygiene

- Rotate a client secret in Google or GitHub, then paste the new one into that Supabase project. Nothing else changes.
- If a secret is exposed, rotate it immediately for that environment only.
- Record who owns each OAuth app (in your password manager entry), so access is not lost if one person leaves.
