"use client";

import { useEffect, useState } from "react";

const PREVIEW_STORAGE_KEY = "google_preview_origin";

export default function CompletePage() {
  const [status, setStatus] = useState("Finalizing sign-in…");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const owner = params.get("owner") ?? "";
    const returnToParam = params.get("returnTo") ?? "";
    const storedPreview = localStorage.getItem(PREVIEW_STORAGE_KEY) ?? "";
    const targetOrigin = returnToParam || storedPreview;

    if (!owner) {
      setStatus("Missing session information.");
      return;
    }

    if (targetOrigin) {
      const finishUrl = new URL("/auth/finish", targetOrigin);
      finishUrl.searchParams.set("owner", owner);
      setStatus("Redirecting back to preview deployment…");
      window.location.replace(finishUrl.toString());
      return;
    }

    setStatus("Redirecting to dashboard…");
    window.location.replace("/dashboard");
  }, []);

  return (
    <main style={{ padding: "2rem", fontFamily: "system-ui, sans-serif" }}>
      <h1>Google Connected</h1>
      <p>{status}</p>
    </main>
  );
}
