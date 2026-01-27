import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type CalendarSettingsUpdate = {
  calendar_id: string;
  calendar_role: "real" | "time_block" | "ignore";
  sync_enabled?: boolean;
};

type CalendarSettingsRequest = {
  updates: CalendarSettingsUpdate[];
};

type CalendarSettingsPersist = {
  calendar_id: string;
  calendar_role: CalendarSettingsUpdate["calendar_role"];
  sync_enabled: boolean;
};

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

const fetchCalendars = async (supabase: ReturnType<typeof getSupabaseClient>) => {
  const { data, error } = await supabase
    .from("calendar_sync_state")
    .select("calendar_id, calendar_name, access_role, calendar_role, sync_enabled")
    .order("calendar_name", { ascending: true, nullsFirst: false });

  if (error) {
    throw error;
  }

  return data ?? [];
};

const isValidCalendarRole = (
  role: string
): role is CalendarSettingsUpdate["calendar_role"] =>
  role === "real" || role === "time_block" || role === "ignore";

export async function GET() {
  try {
    const supabase = getSupabaseClient();
    const calendars = await fetchCalendars(supabase);
    return NextResponse.json({ calendars });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Failed to load calendar settings.",
        detail: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  let body: CalendarSettingsRequest;

  try {
    body = (await request.json()) as CalendarSettingsRequest;
  } catch (error) {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400 }
    );
  }

  if (!Array.isArray(body.updates) || body.updates.length === 0) {
    return NextResponse.json(
      { error: "updates must be a non-empty array." },
      { status: 400 }
    );
  }

  const invalidRoles = body.updates.filter(
    (update) =>
      !update.calendar_role || !isValidCalendarRole(update.calendar_role)
  );
  if (invalidRoles.length > 0) {
    return NextResponse.json(
      { error: "calendar_role must be real, time_block, or ignore." },
      { status: 400 }
    );
  }

  const invalidSyncEnabled = body.updates.filter(
    (update) =>
      update.sync_enabled !== undefined &&
      typeof update.sync_enabled !== "boolean"
  );
  if (invalidSyncEnabled.length > 0) {
    return NextResponse.json(
      { error: "sync_enabled must be a boolean when provided." },
      { status: 400 }
    );
  }

  const updatesMissingIds = body.updates.filter(
    (update) => !update.calendar_id
  );
  if (updatesMissingIds.length > 0) {
    return NextResponse.json(
      { error: "calendar_id is required for all updates." },
      { status: 400 }
    );
  }

  const requestedTimeBlocks = body.updates.filter(
    (update) => update.calendar_role === "time_block"
  );
  if (requestedTimeBlocks.length > 1) {
    return NextResponse.json(
      { error: "Only one calendar can be time_block." },
      { status: 400 }
    );
  }

  try {
    const supabase = getSupabaseClient();
    const updateIds = body.updates.map((update) => update.calendar_id);
    const { data: existingRows, error } = await supabase
      .from("calendar_sync_state")
      .select("calendar_id, calendar_role, sync_enabled")
      .in("calendar_id", updateIds);

    if (error) {
      throw error;
    }

    const existingById = new Map(
      (existingRows ?? []).map((row) => [row.calendar_id, row])
    );

    const unknownIds = updateIds.filter((id) => !existingById.has(id));
    if (unknownIds.length > 0) {
      return NextResponse.json(
        { error: "Unknown calendar_id values.", detail: unknownIds },
        { status: 400 }
      );
    }

    const updateMap = new Map<string, CalendarSettingsUpdate>();
    body.updates.forEach((update) => {
      updateMap.set(update.calendar_id, update);
    });

    const updatedRows: CalendarSettingsPersist[] = body.updates.map((update) => {
      const existing = existingById.get(update.calendar_id);
      const baseSyncEnabled =
        update.sync_enabled ?? existing?.sync_enabled ?? false;
      const enforcedSyncEnabled =
        update.calendar_role === "time_block" ? true : baseSyncEnabled;

      return {
        calendar_id: update.calendar_id,
        calendar_role: update.calendar_role,
        sync_enabled: enforcedSyncEnabled,
      };
    });

    if (requestedTimeBlocks.length === 1) {
      const requestedId = requestedTimeBlocks[0].calendar_id;
      const { data: timeBlockRows, error: timeBlockError } = await supabase
        .from("calendar_sync_state")
        .select("calendar_id, sync_enabled")
        .eq("calendar_role", "time_block");

      if (timeBlockError) {
        throw timeBlockError;
      }

      const autoClearUpdates: CalendarSettingsPersist[] = (timeBlockRows ?? [])
        .filter((row) => row.calendar_id !== requestedId)
        .filter((row) => !updateMap.has(row.calendar_id))
        .map((row) => ({
          calendar_id: row.calendar_id,
          calendar_role: row.sync_enabled ? "real" : "ignore",
          sync_enabled: row.sync_enabled ?? false,
        }));

      updatedRows.push(...autoClearUpdates);
    }

    if (updatedRows.length > 0) {
      const { error: updateError } = await supabase
        .from("calendar_sync_state")
        .upsert(updatedRows, { onConflict: "calendar_id" });

      if (updateError) {
        throw updateError;
      }
    }

    const calendars = await fetchCalendars(supabase);
    return NextResponse.json({ calendars });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Failed to update calendar settings.",
        detail: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
