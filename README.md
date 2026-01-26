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
