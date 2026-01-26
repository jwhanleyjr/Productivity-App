"use client";

import { useEffect, useState } from "react";

export default function FinishPage() {
  const [status, setStatus] = useState("Setting up your session…");

  useEffect(() => {
    const finish = async () => {
      const params = new URLSearchParams(window.location.search);
      const owner = params.get("owner") ?? "";
      if (!owner) {
        setStatus("Missing session information.");
        return;
      }

      try {
        const response = await fetch(`/api/auth/session?owner=${encodeURIComponent(owner)}`);
        if (!response.ok) {
          setStatus("Unable to confirm your Google session.");
          return;
        }
        setStatus("Redirecting to dashboard…");
        window.location.replace("/dashboard");
      } catch (error) {
        setStatus("Unable to reach the session endpoint.");
      }
    };

    void finish();
  }, []);

  return (
    <main style={{ padding: "2rem", fontFamily: "system-ui, sans-serif" }}>
      <h1>Almost there</h1>
      <p>{status}</p>
    </main>
  );
}
