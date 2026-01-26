import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const OWNER_COOKIE_NAME = "google_owner_key";

const getSupabaseClient = () => {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing Supabase configuration.");
  }
  return createClient(supabaseUrl, serviceRoleKey);
};

const getTokensTable = () => {
  const schema = process.env.SUPABASE_TOKENS_SCHEMA ?? "public";
  return `${schema}.google_oauth_tokens`;
};

export async function GET(req: NextRequest) {
  const ownerKey = req.nextUrl.searchParams.get("owner") ?? "";
  if (!ownerKey) {
    return NextResponse.json({ error: "Missing owner key." }, { status: 400 });
  }

  const supabase = getSupabaseClient();
  const { data: tokenRow, error } = await supabase
    .from(getTokensTable())
    .select("id")
    .eq("owner_key", ownerKey)
    .eq("provider", "google")
    .maybeSingle();

  if (error || !tokenRow?.id) {
    return NextResponse.json(
      { error: "Unable to verify Google session." },
      { status: 401 }
    );
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(OWNER_COOKIE_NAME, ownerKey, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}
