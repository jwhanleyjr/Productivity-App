import { NextRequest, NextResponse } from "next/server";
import { google } from "googleapis";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE_NAME = "google_refresh_token";

export async function GET(req: NextRequest) {
  const refreshToken = req.cookies.get(COOKIE_NAME)?.value ?? "";

  if (!refreshToken) {
    return NextResponse.json(
      { error: "Missing refresh token. Sign in again to authorize." },
      { status: 401 }
    );
  }

  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.json(
      { error: "Missing Google OAuth client configuration" },
      { status: 400 }
    );
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );

  oauth2Client.setCredentials({
    refresh_token: refreshToken,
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
