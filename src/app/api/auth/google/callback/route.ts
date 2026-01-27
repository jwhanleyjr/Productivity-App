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
  const schema = process.env.SUPABASE_TOKENS_SCHEMA ?? "public";
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing Supabase configuration.");
  }
  return createClient(supabaseUrl, serviceRoleKey, {
    db: { schema },
  });
};

const getTokensSchema = () => process.env.SUPABASE_TOKENS_SCHEMA ?? "public";

const getOwnerFromIdToken = (idToken: string) => {
  const [, payload] = idToken.split(".");
  if (!payload) {
    return null;
  }
  const decoded = Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64")
    .toString("utf8");
  const data = JSON.parse(decoded) as { email?: string; sub?: string };
  return data.email ?? data.sub ?? null;
};

export async function GET(req: Request) {
  const requestUrl = new URL(req.url);
  const { searchParams } = requestUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const appBaseUrl = process.env.APP_BASE_URL;
  const redirectUri =
    appBaseUrl?.replace(/\/$/, "")?.concat("/api/auth/google/callback") ??
    process.env.GOOGLE_REDIRECT_URI;

  if (!code) {
    return NextResponse.json({ error: "Missing code" }, { status: 400 });
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri
  );

  const { tokens } = await oauth2Client.getToken(code);
  const refreshToken = tokens.refresh_token;
  console.info("google_oauth_callback_tokens", {
    hasAccessToken: Boolean(tokens.access_token),
    hasRefreshToken: Boolean(tokens.refresh_token),
    hasIdToken: Boolean(tokens.id_token),
    scope: tokens.scope ?? null,
    tokenType: tokens.token_type ?? null,
    expiryDate: tokens.expiry_date ?? null,
  });

  const fallbackReturnTo =
    appBaseUrl ??
    redirectUri?.replace(/\/api\/auth\/google\/callback$/, "") ??
    new URL(req.url).origin;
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

  let accessToken = tokens.access_token ?? null;
  if (!accessToken) {
    const refreshed = await oauth2Client.getAccessToken();
    console.info("google_oauth_access_token_refresh", {
      hasToken: Boolean(refreshed.token),
    });
    accessToken = refreshed.token ?? null;
  }

  if (!accessToken) {
    return NextResponse.json(
      { error: "Missing access token from Google." },
      { status: 400 }
    );
  }

  oauth2Client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
  let ownerKey: string | null = null;
  let userInfoError: unknown = null;

  if (accessToken) {
    try {
      const userInfo = await oauth2.userinfo.get();
      ownerKey = userInfo.data.email ?? userInfo.data.id ?? null;
    } catch (error) {
      userInfoError = error;
    }
  }

  if (!ownerKey && tokens.id_token) {
    ownerKey = getOwnerFromIdToken(tokens.id_token);
  }

  if (!ownerKey) {
    return NextResponse.json(
      {
        error:
          "Unable to resolve Google user identity. Ensure openid/email scopes are granted.",
        detail: userInfoError ? "Google userinfo request failed." : null,
      },
      { status: 400 }
    );
  }

  const supabase = getSupabaseClient();
  const tokensSchema = getTokensSchema();
  console.info("google_oauth_tokens_lookup", { schema: tokensSchema });
  const { data: existingToken, error: selectError } = await supabase
    .from("google_oauth_tokens")
    .select("id")
    .eq("owner_key", ownerKey)
    .eq("provider", "google")
    .maybeSingle();

  if (selectError) {
    console.error("google_oauth_token_lookup_failed", {
      schema: tokensSchema,
      message: selectError.message ?? null,
      details: selectError.details ?? null,
      hint: selectError.hint ?? null,
      code: selectError.code ?? null,
    });
    return NextResponse.json(
      {
        error: "Unable to check existing token state.",
        detail: selectError.message ?? null,
        hint: selectError.hint ?? null,
        code: selectError.code ?? null,
      },
      { status: 500 }
    );
  }

  if (existingToken?.id) {
    console.info("google_oauth_token_update_attempt", {
      schema: tokensSchema,
      ownerKey,
      tokenId: existingToken.id,
    });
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
      console.error("google_oauth_token_update_failed", {
        schema: tokensSchema,
        message: updateError.message ?? null,
        details: updateError.details ?? null,
        hint: updateError.hint ?? null,
        code: updateError.code ?? null,
      });
      return NextResponse.json(
        {
          error: "Unable to update refresh token.",
          detail: updateError.message ?? null,
          hint: updateError.hint ?? null,
          code: updateError.code ?? null,
        },
        { status: 500 }
      );
    }
    console.info("google_oauth_token_update_succeeded", {
      schema: tokensSchema,
      ownerKey,
      tokenId: existingToken.id,
    });
  } else {
    console.info("google_oauth_token_insert_attempt", {
      schema: tokensSchema,
      ownerKey,
    });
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
      console.error("google_oauth_token_insert_failed", {
        schema: tokensSchema,
        message: insertError.message ?? null,
        details: insertError.details ?? null,
        hint: insertError.hint ?? null,
        code: insertError.code ?? null,
      });
      return NextResponse.json(
        {
          error: "Unable to store refresh token.",
          detail: insertError.message ?? null,
          hint: insertError.hint ?? null,
          code: insertError.code ?? null,
        },
        { status: 500 }
      );
    }
    console.info("google_oauth_token_insert_succeeded", {
      schema: tokensSchema,
      ownerKey,
    });
  }

  const decodedState = state ? decodeURIComponent(state) : "";
  const returnTo = decodedState
    ? sanitizeReturnTo(decodedState, fallbackReturnTo)
    : "";

  const completionUrl = new URL("/auth/complete", requestUrl.origin);
  completionUrl.searchParams.set("owner", ownerKey);
  if (returnTo) {
    completionUrl.searchParams.set("returnTo", returnTo);
  }

  const response = NextResponse.redirect(completionUrl.toString());
  response.cookies.set(OWNER_COOKIE_NAME, ownerKey, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return response;
}
