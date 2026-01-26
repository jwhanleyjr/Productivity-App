import { NextResponse } from "next/server";
import { google } from "googleapis";

const sanitizeReturnTo = (returnTo: string, fallback: string) => {
  try {
    const parsed = new URL(returnTo);
    if (parsed.protocol !== "https:") {
      return fallback;
    }
    const fallbackHost = new URL(fallback).hostname;
    if (parsed.hostname === fallbackHost || parsed.hostname.endsWith(".vercel.app")) {
      return parsed.toString();
    }
  } catch (error) {
    return fallback;
  }
  return fallback;
};

export async function GET(req: Request) {
  const requestUrl = new URL(req.url);
  const returnToParam = requestUrl.searchParams.get("returnTo") ?? "";
  const appBaseUrl = process.env.APP_BASE_URL;
  const redirectUri =
    appBaseUrl?.replace(/\/$/, "")?.concat("/api/auth/google/callback") ??
    process.env.GOOGLE_REDIRECT_URI;
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri
  );

  const fallbackReturnTo =
    appBaseUrl ??
    redirectUri?.replace(/\/api\/auth\/google\/callback$/, "") ??
    "https://productivity-app.vercel.app";
  const referer = req.headers.get("referer") ?? "";
  const stateValue = sanitizeReturnTo(returnToParam || referer, fallbackReturnTo);

  const scopes = [
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/calendar.readonly",
    "https://www.googleapis.com/auth/tasks",
  ];

  const url = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: scopes,
    state: encodeURIComponent(stateValue),
    redirect_uri: redirectUri,
  });

  return NextResponse.redirect(url);
}
