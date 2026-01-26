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
- `GET /api/auth/google/callback` exchanges the OAuth code for tokens and returns
  a redirect back to the originating URL (via `state`) after storing the refresh
  token in Supabase.
- `GET /api/google/data` returns upcoming events and tasks for the signed-in user.
- `GET /api/google/smoke-test` uses the refresh token to list calendars and task
  lists.

## Deploying on Vercel (Google OAuth)

> Note: This is a Next.js app. In Vercel, set the Framework Preset to **Next.js**
> and leave **Output Directory** blank. If it's set to `public`, you'll get 404s
> because Vercel treats the deployment as a static site.

1. In Google Cloud Console, create OAuth credentials (Web application).
2. Add the authorized redirect URI:
   - `https://<your-vercel-domain>/api/auth/google/callback`
3. Add the authorized JavaScript origin:
   - `https://<your-vercel-domain>`
4. In Vercel project settings, add these environment variables:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REDIRECT_URI` (must match the redirect URI above)
   - `GOOGLE_REDIRECT_URI_DYNAMIC` (optional; set to `true` to use the current
     request origin for the OAuth callback in preview deployments)
   - `APP_BASE_URL` (optional; set to your production app URL only if you want
     to force callbacks onto the production domain)
   - `GOOGLE_REFRESH_TOKEN` (optional, required for `/api/google/smoke-test`)
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side only, keep private)
5. For **Preview** deployments, add the preview domain redirect URI in Google
   Cloud Console and set a matching `GOOGLE_REDIRECT_URI` in the **Preview**
   environment (the value must match exactly; wildcards are not supported).
6. If you see `Error 400: redirect_uri_mismatch`, confirm:
   - The exact `GOOGLE_REDIRECT_URI` value matches a registered Google OAuth
     redirect URI (character-for-character).
   - The Vercel environment (Production vs Preview) uses the matching redirect
     URI for that deployment URL.
7. Deploy and visit `/api/auth/google/start` to validate the OAuth flow. The
   app stores the originating URL in the OAuth `state` parameter so preview
   deployments redirect back to the preview URL after auth.
8. Visit `/dashboard` to see events and tasks after signing in.
