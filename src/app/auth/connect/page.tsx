"use client";

import { useEffect, useState } from "react";

const PREVIEW_STORAGE_KEY = "google_preview_origin";

export default function ConnectPage() {
  const [message, setMessage] = useState("Preparing Google sign-in…");

  useEffect(() => {
    const currentOrigin = window.location.origin;
    const productionOrigin =
      process.env.NEXT_PUBLIC_APP_BASE_URL ?? currentOrigin;
    const params = new URLSearchParams(window.location.search);
    const returnToParam = params.get("returnTo") ?? "";
    const isPreviewHost =
      currentOrigin !== productionOrigin && currentOrigin.endsWith(".vercel.app");
    const previewOrigin =
      returnToParam || (isPreviewHost ? currentOrigin : "");

    if (previewOrigin) {
      localStorage.setItem(PREVIEW_STORAGE_KEY, previewOrigin);
    }

    if (currentOrigin !== productionOrigin) {
      const redirectUrl = new URL("/auth/connect", productionOrigin);
      if (previewOrigin) {
        redirectUrl.searchParams.set("returnTo", previewOrigin);
      }
      window.location.replace(redirectUrl.toString());
      return;
    }

    const oauthUrl = new URL("/api/auth/google/start", currentOrigin);
    if (previewOrigin) {
      oauthUrl.searchParams.set("returnTo", previewOrigin);
    }
    setMessage("Redirecting to Google…");
    window.location.replace(oauthUrl.toString());
  }, []);

  return (
    <main style={{ padding: "2rem", fontFamily: "system-ui, sans-serif" }}>
      <h1>Connect Google</h1>
      <p>{message}</p>
    </main>
  );
}
