import { NextResponse } from "next/server";
import { google } from "googleapis";
import { createClient } from "@supabase/supabase-js";

const OWNER_COOKIE_NAME = "google_owner_key";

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

const getSupabaseClient = () => {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing Supabase configuration.");
  }
  return createClient(supabaseUrl, serviceRoleKey);
};

export async function GET(req: Request) {
  const requestUrl = new URL(req.url);
  const appBaseUrl = process.env.APP_BASE_URL ?? requestUrl.origin;
  const appBaseHost = new URL(appBaseUrl).hostname;

  if (requestUrl.hostname !== appBaseHost) {
    const redirectUrl = new URL(requestUrl.pathname, appBaseUrl);
    redirectUrl.search = requestUrl.search;
    return NextResponse.redirect(redirectUrl);
  }

  const { searchParams } = requestUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");

  if (!code) {
    return NextResponse.json({ error: "Missing code" }, { status: 400 });
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );

  const { tokens } = await oauth2Client.getToken(code);
  const refreshToken = tokens.refresh_token;

  const fallbackReturnTo =
    process.env.APP_BASE_URL ??
    process.env.GOOGLE_REDIRECT_URI?.replace(/\/api\/auth\/google\/callback$/, "") ??
    new URL(req.url).origin;
  const returnTo = state
    ? sanitizeReturnTo(decodeURIComponent(state), fallbackReturnTo)
    : `${fallbackReturnTo.replace(/\/$/, "")}/dashboard`;

  const response = NextResponse.redirect(returnTo);
  if (!refreshToken) {
    return NextResponse.json(
      { error: "Missing refresh token. Revoke and reconnect to Google." },
      { status: 400 }
    );
  }

  oauth2Client.setCredentials({
    access_token: tokens.access_token ?? undefined,
    refresh_token: refreshToken,
  });

  const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
  const userInfo = await oauth2.userinfo.get();
  const ownerKey =
    userInfo.data.email ??
    userInfo.data.id ??
    `google-${Date.now().toString(36)}`;

  const supabase = getSupabaseClient();
  const { data: existingToken, error: selectError } = await supabase
    .from("google_oauth_tokens")
    .select("id")
    .eq("owner_key", ownerKey)
    .eq("provider", "google")
    .maybeSingle();

  if (selectError) {
    return NextResponse.json(
      { error: "Unable to check existing token state." },
      { status: 500 }
    );
  }

  if (existingToken?.id) {
    const { error: updateError } = await supabase
      .from("google_oauth_tokens")
      .update({
        refresh_token: refreshToken,
        scope: tokens.scope ?? null,
        token_type: tokens.token_type ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existingToken.id);

    if (updateError) {
      return NextResponse.json(
        { error: "Unable to update refresh token." },
        { status: 500 }
      );
    }
  } else {
    const { error: insertError } = await supabase
      .from("google_oauth_tokens")
      .insert({
        provider: "google",
        owner_key: ownerKey,
        refresh_token: refreshToken,
        scope: tokens.scope ?? null,
        token_type: tokens.token_type ?? null,
      });

    if (insertError) {
      return NextResponse.json(
        { error: "Unable to store refresh token." },
        { status: 500 }
      );
    }
  }

  response.cookies.set(OWNER_COOKIE_NAME, ownerKey, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return response;
}
