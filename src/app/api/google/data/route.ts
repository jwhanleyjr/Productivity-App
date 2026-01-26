import { NextRequest, NextResponse } from "next/server";
import { google } from "googleapis";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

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
  const ownerKey = req.cookies.get(OWNER_COOKIE_NAME)?.value ?? "";

  if (!ownerKey) {
    return NextResponse.json(
      { error: "Missing Google session. Sign in again to authorize." },
      { status: 401 }
    );
  }

  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.json(
      { error: "Missing Google OAuth client configuration" },
      { status: 400 }
    );
  }

  const supabase = getSupabaseClient();
  const { data: tokenRow, error: tokenError } = await supabase
    .from(getTokensTable())
    .select("refresh_token")
    .eq("owner_key", ownerKey)
    .eq("provider", "google")
    .maybeSingle();

  if (tokenError || !tokenRow?.refresh_token) {
    return NextResponse.json(
      { error: "No refresh token stored for this account." },
      { status: 401 }
    );
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );

  oauth2Client.setCredentials({
    refresh_token: tokenRow.refresh_token,
  });

  const calendar = google.calendar({ version: "v3", auth: oauth2Client });
  const tasks = google.tasks({ version: "v1", auth: oauth2Client });

  const now = new Date().toISOString();
  const eventsResponse = await calendar.events.list({
    calendarId: "primary",
    maxResults: 10,
    orderBy: "startTime",
    singleEvents: true,
    timeMin: now,
  });

  const taskListsResponse = await tasks.tasklists.list({ maxResults: 10 });
  const firstTaskList = taskListsResponse.data.items?.[0];
  const tasksResponse = firstTaskList
    ? await tasks.tasks.list({
        tasklist: firstTaskList.id ?? "",
        maxResults: 10,
        showCompleted: false,
      })
    : null;

  return NextResponse.json({
    ok: true,
    events: (eventsResponse.data.items ?? []).map((event) => ({
      id: event.id,
      summary: event.summary,
      start: event.start?.dateTime ?? event.start?.date,
      end: event.end?.dateTime ?? event.end?.date,
    })),
    tasks: (tasksResponse?.data.items ?? []).map((task) => ({
      id: task.id,
      title: task.title,
      due: task.due,
      status: task.status,
    })),
    tasklist: firstTaskList
      ? { id: firstTaskList.id, title: firstTaskList.title }
      : null,
  });
}
