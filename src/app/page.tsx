export default function Home() {
  return (
    <main style={{ padding: "2rem", fontFamily: "system-ui, sans-serif" }}>
      <h1>Productivity Prototype</h1>
      <p>
        OAuth routes are now available under <code>/api/auth/google/start</code> and
        <code> /api/auth/google/callback</code>.
      </p>
      <div style={{ display: "flex", gap: "1rem", marginTop: "1.5rem" }}>
        <a
          href="/api/auth/google/start"
          style={{
            padding: "0.75rem 1.25rem",
            borderRadius: "999px",
            background: "#1a73e8",
            color: "#fff",
            textDecoration: "none",
            fontWeight: 600,
          }}
        >
          Connect Google
        </a>
        <a
          href="/dashboard"
          style={{
            padding: "0.75rem 1.25rem",
            borderRadius: "999px",
            border: "1px solid #1a73e8",
            color: "#1a73e8",
            textDecoration: "none",
            fontWeight: 600,
          }}
        >
          View Dashboard
        </a>
      </div>
    </main>
  );
}
