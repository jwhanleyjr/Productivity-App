export default function Home() {
  return (
    <main style={{ padding: "2rem", fontFamily: "system-ui, sans-serif" }}>
      <h1>Productivity App</h1>
      <p>Connect Google to see upcoming events and tasks.</p>
      <p>
        <a href="/auth/connect">Connect Google</a>
      </p>
      <p>
        <a href="/dashboard">View dashboard</a>
      </p>
    </main>
  );
}
