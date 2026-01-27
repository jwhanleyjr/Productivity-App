import { NextRequest, NextResponse } from "next/server";
import { google } from "googleapis";
import type { calendar_v3 } from "googleapis";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const OWNER_COOKIE_NAME = "google_owner_key";

const getSupabaseClient = () => {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const schema =
    process.env.SUPABASE_SYNC_SCHEMA ??
    process.env.SUPABASE_TOKENS_SCHEMA ??
    "public";

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing Supabase configuration.");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    db: { schema },
  });
};

const getGoogleOAuthClient = async (ownerKey: string) => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    throw new Error("Missing Google OAuth client configuration.");
  }

  const supabase = getSupabaseClient();
  const { data: tokenRow, error } = await supabase
    .from("google_oauth_tokens")
    .select("refresh_token")
    .eq("owner_key", ownerKey)
    .eq("provider", "google")
    .maybeSingle();

  if (error || !tokenRow?.refresh_token) {
    throw new Error("No refresh token stored for this account.");
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );

  oauth2Client.setCredentials({
    refresh_token: tokenRow.refresh_token,
  });

  return oauth2Client;
};

const resolveCalendarType = (calendarId: string) => {
  const timeblockId = process.env.TIMEBLOCK_CALENDAR_ID ?? "";
  return calendarId === timeblockId ? "time_block" : "real";
};

const mapCalendarEntry = (entry: calendar_v3.Schema$CalendarListEntry) => {
  const calendarId = entry.id ?? "";
  return {
    calendar_id: calendarId,
    calendar_name: entry.summary ?? "",
    access_role: entry.accessRole ?? "",
    calendar_type: resolveCalendarType(calendarId),
  };
};

const listAllCalendars = async (
  calendar: ReturnType<typeof google.calendar>
) => {
  const calendars: calendar_v3.Schema$CalendarListEntry[] = [];
  let pageToken: string | undefined;

  do {
    const response = await calendar.calendarList.list({
      maxResults: 250,
      pageToken,
    });
    calendars.push(...(response.data.items ?? []));
    pageToken = response.data.nextPageToken ?? undefined;
  } while (pageToken);

  return calendars;
};

export async function POST(req: NextRequest) {
  const ownerKey = req.cookies.get(OWNER_COOKIE_NAME)?.value ?? "";

  if (!ownerKey) {
    return NextResponse.json(
      { error: "Missing Google session. Sign in again to authorize." },
      { status: 401 }
    );
  }

  let calendars: calendar_v3.Schema$CalendarListEntry[] = [];

  try {
    const oauth2Client = await getGoogleOAuthClient(ownerKey);
    const calendarApi = google.calendar({ version: "v3", auth: oauth2Client });
    calendars = await listAllCalendars(calendarApi);
  } catch (error) {
    return NextResponse.json(
      {
        error: "Failed to fetch calendars from Google.",
        detail: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }

  const payload = calendars
    .map(mapCalendarEntry)
    .filter((entry) => entry.calendar_id);

  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from("calendar_sync_state")
      .upsert(payload, { onConflict: "calendar_id" });

    if (error) {
      throw error;
    }
  } catch (error) {
    return NextResponse.json(
      {
        error: "Failed to store calendar metadata in Supabase.",
        detail: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    calendars: payload,
  });
}
