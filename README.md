# Productivity-App

## Local development (Next.js)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create a `.env.local` file based on `.env.local.example` and fill in the Google
   OAuth values.
3. Start the dev server:
   ```bash
   npm run dev
   ```

## OAuth API routes

- `GET /api/auth/google/start` redirects to Google to initiate OAuth consent.
- `GET /api/auth/google/callback` exchanges the OAuth code for tokens and stores
  the refresh token in Supabase before redirecting to `/auth/complete`.
- `GET /api/auth/session` sets the Google session cookie for preview deployments
  after the OAuth flow completes.
- `GET /api/google/data` returns upcoming events and tasks for the signed-in user.
- `GET /api/google/smoke-test` uses the refresh token to list calendars and task
  lists.

## Supabase setup

Create the `google_oauth_tokens` table before testing OAuth locally or in
production. The API routes use the Supabase service role key and default the
client schema to `SUPABASE_TOKENS_SCHEMA` (defaults to `public`), so the table
must exist in that schema.

```sql
create table if not exists public.google_oauth_tokens (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  owner_key text not null,
  refresh_token text not null,
  scope text,
  token_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists google_oauth_tokens_provider_owner_key_idx
  on public.google_oauth_tokens (provider, owner_key);
```

If you store OAuth data in a dedicated schema (for example `private`), set the
environment variable below and create the table in that schema:

```
SUPABASE_TOKENS_SCHEMA=private
```

### OAuth token troubleshooting

If `/api/auth/google/callback` returns `Unable to check existing token state.`
and no rows are inserted:

1. Confirm the deployment environment has `SUPABASE_TOKENS_SCHEMA` set to the
   schema that contains `google_oauth_tokens` (for example `private`).
2. Verify `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` match the project that
   owns the table.
3. Check the Supabase logs for the `google_oauth_token_*` entries to see the
   precise error and schema being used.

## Deploying on Vercel (Google OAuth)

> Note: This is a Next.js app. In Vercel, set the Framework Preset to **Next.js**
> and leave **Output Directory** blank. If it's set to `public`, you'll get 404s
> because Vercel treats the deployment as a static site.

1. In Google Cloud Console, create OAuth credentials (Web application).
2. Add the authorized redirect URI:
   - `https://<your-production-domain>/api/auth/google/callback`
3. Add the authorized JavaScript origin:
   - `https://<your-production-domain>`
4. In Vercel project settings, add these environment variables:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `APP_BASE_URL` (set to your production app URL, e.g.
     `https://your-production-url.com`; the app derives the redirect URI from
     this value so previews always use production OAuth)
   - `GOOGLE_REDIRECT_URI` (optional fallback if `APP_BASE_URL` is not set)
   - Ensure the same Google OAuth client is used for **all** environments so the
     redirect URI matches the client ID configured in Google Cloud Console.
   - `NEXT_PUBLIC_APP_BASE_URL` (same as `APP_BASE_URL`, used by the client
     preview redirect helper)
   - `GOOGLE_REFRESH_TOKEN` (optional, required for `/api/google/smoke-test`)
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side only, keep private)
   - `SUPABASE_TOKENS_SCHEMA` (optional, set to `private` if the table lives in
     that schema)
5. For **Preview** deployments, keep Google OAuth configured only for the
   production redirect URI (wildcards are not supported). The app handles
   previews by:
   - Saving the preview deployment URL in local storage on `/auth/connect`.
   - Redirecting to the production domain to start OAuth with the production
     redirect URI.
   - Returning to the preview deployment via `/auth/complete` → `/auth/finish`
     to set the session cookie.
6. Deploy and visit `/auth/connect` to validate the OAuth flow.
7. Visit `/dashboard` to see events and tasks after signing in.
