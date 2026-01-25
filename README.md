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
  a summary JSON payload.
- `GET /api/google/smoke-test` uses the refresh token to list calendars and task
  lists.

## Deploying on Vercel (Google OAuth)

> Note: If your Vercel project is configured with Output Directory = `public`,
> keep the `public/` folder in the repo (even if empty) to avoid build errors.

1. In Google Cloud Console, create OAuth credentials (Web application).
2. Add the authorized redirect URI:
   - `https://<your-vercel-domain>/api/auth/google/callback`
3. Add the authorized JavaScript origin:
   - `https://<your-vercel-domain>`
4. In Vercel project settings, add these environment variables:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REDIRECT_URI` (must match the redirect URI above)
   - `GOOGLE_REFRESH_TOKEN` (optional, required for `/api/google/smoke-test`)
5. Deploy and visit `/api/auth/google/start` to validate the OAuth flow.
