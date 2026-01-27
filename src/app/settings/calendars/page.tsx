"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type CalendarRole = "real" | "time_block" | "ignore";

type CalendarRow = {
  calendar_id: string;
  calendar_name: string | null;
  access_role: string | null;
  calendar_role: CalendarRole;
  sync_enabled: boolean;
};

type CalendarResponse = {
  calendars: CalendarRow[];
  error?: string;
  detail?: string | string[];
};

const accessRoleLabels: Record<string, string> = {
  owner: "Owner",
  writer: "Writer",
  reader: "Reader",
  freeBusyReader: "Free/Busy",
};

const normalizeCalendars = (rows: CalendarRow[]) =>
  rows.map((row) => ({
    ...row,
    calendar_role: row.calendar_role ?? "ignore",
    sync_enabled:
      row.calendar_role === "time_block"
        ? true
        : row.calendar_role === "ignore"
          ? false
          : row.sync_enabled ?? false,
  }));

export default function CalendarSettingsPage() {
  const [calendars, setCalendars] = useState<CalendarRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [initializing, setInitializing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const loadCalendars = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSuccess(false);

    try {
      const response = await fetch("/api/settings/calendars", {
        cache: "no-store",
      });
      const payload = (await response.json()) as CalendarResponse;

      if (!response.ok) {
        setError(payload.error ?? "Unable to load calendars.");
        setCalendars([]);
        return;
      }

      setCalendars(normalizeCalendars(payload.calendars ?? []));
    } catch (err) {
      setError("Unable to reach calendar settings.");
      setCalendars([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const initializeCalendars = useCallback(async () => {
    setInitializing(true);
    setError(null);
    setSuccess(false);

    try {
      const response = await fetch("/api/sync/calendars/init", {
        method: "POST",
      });
      const payload = (await response.json()) as CalendarResponse;
      if (!response.ok) {
        setError(payload.error ?? "Unable to initialize calendars.");
        return;
      }
      setCalendars(normalizeCalendars(payload.calendars ?? []));
    } catch (err) {
      setError("Unable to initialize calendars.");
    } finally {
      setInitializing(false);
    }
  }, []);

  useEffect(() => {
    void loadCalendars();
  }, [loadCalendars]);

  const timeBlockCalendarId = useMemo(() => {
    return (
      calendars.find((calendar) => calendar.calendar_role === "time_block")
        ?.calendar_id ?? null
    );
  }, [calendars]);

  const updateCalendar = (calendarId: string, updates: Partial<CalendarRow>) => {
    setCalendars((prev) =>
      prev.map((calendar) =>
        calendar.calendar_id === calendarId ? { ...calendar, ...updates } : calendar
      )
    );
  };

  const handleRoleChange = (calendarId: string, role: CalendarRole) => {
    setCalendars((prev) =>
      prev.map((calendar) => {
        if (calendar.calendar_id === calendarId) {
          const syncEnabled =
            role === "time_block"
              ? true
              : role === "ignore"
                ? false
                : calendar.sync_enabled;
          return { ...calendar, calendar_role: role, sync_enabled: syncEnabled };
        }

        if (role === "time_block" && calendar.calendar_role === "time_block") {
          return {
            ...calendar,
            calendar_role: "real",
            sync_enabled: true,
          };
        }

        return calendar;
      })
    );
  };

  const handleSyncToggle = (calendarId: string, enabled: boolean) => {
    updateCalendar(calendarId, {
      sync_enabled: enabled,
      calendar_role: enabled ? "real" : "ignore",
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccess(false);

    try {
      const payload = {
        updates: calendars.map((calendar) => ({
          calendar_id: calendar.calendar_id,
          calendar_role: calendar.calendar_role,
          sync_enabled: calendar.sync_enabled,
        })),
      };

      const response = await fetch("/api/settings/calendars", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as CalendarResponse;
      if (!response.ok) {
        const detail =
          typeof data.detail === "string"
            ? data.detail
            : Array.isArray(data.detail)
              ? data.detail.join(", ")
              : null;
        setError(detail ?? data.error ?? "Unable to save changes.");
        return;
      }

      setCalendars(normalizeCalendars(data.calendars ?? []));
      setSuccess(true);
    } catch (err) {
      setError("Unable to save calendar settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main style={{ padding: "2rem", fontFamily: "system-ui, sans-serif" }}>
      <header style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
        <div>
          <h1 style={{ marginBottom: "0.25rem" }}>Calendar Settings</h1>
          <p style={{ marginTop: 0, color: "#4b5563" }}>
            Time Blocking calendar is your Ideal Week template. Commitments
            calendars block availability.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
          <button
            type="button"
            onClick={loadCalendars}
            disabled={loading || initializing}
            style={{
              padding: "0.45rem 0.9rem",
              borderRadius: "0.5rem",
              border: "1px solid #d1d5db",
              background: "#fff",
              cursor: loading || initializing ? "not-allowed" : "pointer",
            }}
          >
            Refresh list
          </button>
          <button
            type="button"
            onClick={initializeCalendars}
            disabled={loading || initializing}
            style={{
              padding: "0.45rem 0.9rem",
              borderRadius: "0.5rem",
              border: "1px solid #d1d5db",
              background: "#fff",
              cursor: loading || initializing ? "not-allowed" : "pointer",
            }}
          >
            {initializing ? "Initializing..." : "Initialize calendars"}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loading || initializing || calendars.length === 0}
            style={{
              padding: "0.45rem 1.2rem",
              borderRadius: "0.5rem",
              border: "1px solid #111827",
              background: "#111827",
              color: "#fff",
              cursor: saving || initializing ? "not-allowed" : "pointer",
            }}
          >
            {saving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </header>

      {error ? (
        <div style={{ marginTop: "1rem", color: "#b00020" }}>{error}</div>
      ) : null}
      {success ? (
        <div style={{ marginTop: "1rem", color: "#047857" }}>Saved</div>
      ) : null}

      {loading || initializing ? (
        <p style={{ marginTop: "1.5rem" }}>Loading calendars...</p>
      ) : calendars.length === 0 ? (
        <div style={{ marginTop: "1.5rem" }}>
          <p>No calendars found.</p>
          <button
            type="button"
            onClick={initializeCalendars}
            style={{
              marginTop: "0.75rem",
              padding: "0.45rem 0.9rem",
              borderRadius: "0.5rem",
              border: "1px solid #d1d5db",
              background: "#fff",
              cursor: "pointer",
            }}
          >
            Initialize calendars
          </button>
        </div>
      ) : (
        <div
          style={{
            marginTop: "1.5rem",
            border: "1px solid #e5e7eb",
            borderRadius: "0.75rem",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "2fr 1fr 2fr 1fr",
              background: "#f9fafb",
              padding: "0.75rem 1rem",
              fontWeight: 600,
              fontSize: "0.9rem",
            }}
          >
            <span>Calendar</span>
            <span>Access</span>
            <span>Role</span>
            <span>Sync enabled</span>
          </div>
          {calendars.map((calendar) => {
            const accessLabel =
              (calendar.access_role && accessRoleLabels[calendar.access_role]) ??
              calendar.access_role ??
              "Unknown";
            const showWarning = calendar.access_role === "freeBusyReader";

            return (
              <div
                key={calendar.calendar_id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "2fr 1fr 2fr 1fr",
                  alignItems: "center",
                  padding: "0.75rem 1rem",
                  borderTop: "1px solid #e5e7eb",
                  gap: "0.5rem",
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {calendar.calendar_name ?? "Untitled calendar"}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>
                    {calendar.calendar_id}
                  </div>
                </div>
                <div>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.3rem",
                      padding: "0.2rem 0.5rem",
                      borderRadius: "999px",
                      background: "#eef2ff",
                      color: "#3730a3",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                    }}
                  >
                    {accessLabel}
                    {showWarning ? (
                      <span
                        title="Details are hidden; event titles/descriptions may be unavailable."
                        aria-label="Limited details warning"
                      >
                        ⚠️
                      </span>
                    ) : null}
                  </span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
                  {(["time_block", "real", "ignore"] as CalendarRole[]).map(
                    (role) => {
                      const label =
                        role === "time_block"
                          ? "Time Blocking"
                          : role === "real"
                            ? "Commitments"
                            : "Ignored";
                      return (
                        <label
                          key={`${calendar.calendar_id}-${role}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.35rem",
                            fontSize: "0.85rem",
                          }}
                        >
                          <input
                            type="radio"
                            name={`role-${calendar.calendar_id}`}
                            checked={calendar.calendar_role === role}
                            onChange={() => handleRoleChange(calendar.calendar_id, role)}
                          />
                          {label}
                        </label>
                      );
                    }
                  )}
                </div>
                <div>
                  {calendar.calendar_role === "real" ? (
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.5rem",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={calendar.sync_enabled}
                        onChange={(event) =>
                          handleSyncToggle(calendar.calendar_id, event.target.checked)
                        }
                      />
                      Enabled
                    </label>
                  ) : calendar.calendar_role === "time_block" ? (
                    <span style={{ color: "#047857", fontWeight: 600 }}>
                      Enabled
                    </span>
                  ) : (
                    <span style={{ color: "#6b7280" }}>Disabled</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {timeBlockCalendarId ? null : (
        <p style={{ marginTop: "1rem", color: "#b45309" }}>
          Select exactly one calendar for Time Blocking.
        </p>
      )}
    </main>
  );
}
