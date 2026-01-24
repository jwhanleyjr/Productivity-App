export default function HomePage() {
  return (
    <main style={{ padding: "2rem", fontFamily: "sans-serif" }}>
      <h1>Productivity App</h1>
      <p>
        Your Next.js deployment is live. Use the Google OAuth routes to connect
        Calendar and Tasks.
      </p>
      <ul>
        <li>
          <a href="/api/auth/google/start">Start Google OAuth</a>
        </li>
        <li>
          <a href="/api/google/smoke-test">Smoke test (requires refresh token)</a>
        </li>
      </ul>
    </main>
  );
}
