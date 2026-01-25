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
