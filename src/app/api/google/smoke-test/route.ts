import { NextResponse } from "next/server";
import { google } from "googleapis";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  if (!process.env.GOOGLE_REFRESH_TOKEN) {
    return NextResponse.json(
      { error: "Missing GOOGLE_REFRESH_TOKEN" },
      { status: 400 }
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
    refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
  });

  const calendar = google.calendar({ version: "v3", auth: oauth2Client });
  const tasks = google.tasks({ version: "v1", auth: oauth2Client });

  const calList = await calendar.calendarList.list({ maxResults: 50 });
  const taskLists = await tasks.tasklists.list({ maxResults: 20 });

  return NextResponse.json({
    ok: true,
    calendars: (calList.data.items ?? []).map((c) => ({
      summary: c.summary,
      id: c.id,
      accessRole: c.accessRole,
      primary: c.primary ?? false,
    })),
    tasklists: (taskLists.data.items ?? []).map((t) => ({
      title: t.title,
      id: t.id,
    })),
  });
}
