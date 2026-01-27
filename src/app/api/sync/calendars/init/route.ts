import { NextRequest, NextResponse } from "next/server";
import { google } from "googleapis";
import type { calendar_v3 } from "googleapis";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const OWNER_COOKIE_NAME = "google_owner_key";
const DEFAULT_CALENDAR_ROLE = "ignore";
const DEFAULT_SYNC_ENABLED = false;

type CalendarSyncStateRow = {
  calendar_id: string;
  calendar_name: string | null;
  access_role: string | null;
  calendar_role: "real" | "time_block" | "ignore" | null;
  sync_enabled: boolean | null;
};

type CalendarSyncExistingRow = {
  calendar_id: string;
  calendar_role: CalendarSyncStateRow["calendar_role"];
  sync_enabled: CalendarSyncStateRow["sync_enabled"];
};

const getSupabaseClient = (schema: string) => {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing Supabase configuration.");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    db: { schema },
  });
};

const getTokensSchema = () => process.env.SUPABASE_TOKENS_SCHEMA ?? "public";
const getSyncSchema = () => process.env.SUPABASE_SYNC_SCHEMA ?? "public";

const getGoogleOAuthClient = async (ownerKey: string) => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    throw new Error("Missing Google OAuth client configuration.");
  }

  const supabase = getSupabaseClient(getTokensSchema());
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

const resolveCalendarType = (calendarId: string) => {
  const timeblockId = process.env.TIMEBLOCK_CALENDAR_ID ?? "";
  return calendarId === timeblockId ? "time_block" : "real";
};

const normalizeCalendar = (entry: calendar_v3.Schema$CalendarListEntry) => {
  const calendarId = entry.id ?? "";
  return {
    calendar_id: calendarId,
    calendar_name: entry.summary ?? "",
    access_role: entry.accessRole ?? "",
    calendar_type: resolveCalendarType(calendarId),
  };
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

  const normalizedCalendars = calendars
    .map(normalizeCalendar)
    .filter((entry) => entry.calendar_id);
  const calendarIds = normalizedCalendars.map((entry) => entry.calendar_id);

  let existingRows: CalendarSyncExistingRow[] = [];

  if (calendarIds.length > 0) {
    try {
      const supabase = getSupabaseClient(getSyncSchema());
      const { data, error } = await supabase
        .from("calendar_sync_state")
        .select("calendar_id, calendar_role, sync_enabled")
        .in("calendar_id", calendarIds);

      if (error) {
        throw error;
      }

      existingRows = (data ?? []) as CalendarSyncExistingRow[];
    } catch (error) {
      return NextResponse.json(
        {
          error: "Failed to read existing calendar sync state from Supabase.",
          detail: error instanceof Error ? error.message : "Unknown error",
        },
        { status: 500 }
      );
    }
  }

  const existingRowsById = new Map(
    existingRows.map((row) => [row.calendar_id, row])
  );

  const newRows = normalizedCalendars.filter(
    (calendar) => !existingRowsById.has(calendar.calendar_id)
  );
  const existingUpdates = normalizedCalendars.filter((calendar) =>
    existingRowsById.has(calendar.calendar_id)
  );

  try {
    const supabase = getSupabaseClient(getSyncSchema());

    const inserts = newRows.map((calendar) => ({
      ...calendar,
      calendar_role: DEFAULT_CALENDAR_ROLE,
      sync_enabled: DEFAULT_SYNC_ENABLED,
    }));

    const updates = existingUpdates.map((calendar) => ({
      calendar_id: calendar.calendar_id,
      calendar_name: calendar.calendar_name,
      access_role: calendar.access_role,
      calendar_type: calendar.calendar_type,
    }));

    const upsertPayload = [...updates, ...inserts];

    if (upsertPayload.length > 0) {
      const { error } = await supabase
        .from("calendar_sync_state")
        .upsert(upsertPayload, { onConflict: "calendar_id" });

      if (error) {
        throw error;
      }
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

  const responseCalendars = normalizedCalendars.map((calendar) => {
    const existing = existingRowsById.get(calendar.calendar_id);
    return {
      ...calendar,
      calendar_role: existing?.calendar_role ?? DEFAULT_CALENDAR_ROLE,
      sync_enabled: existing?.sync_enabled ?? DEFAULT_SYNC_ENABLED,
    };
  });

  return NextResponse.json({
    calendars: responseCalendars,
  });
}
