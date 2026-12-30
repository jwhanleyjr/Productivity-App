"use client";

import { useEffect, useState } from "react";

type EventItem = {
  id: string | null | undefined;
  summary: string | null | undefined;
  start: string | null | undefined;
  end: string | null | undefined;
};

type TaskItem = {
  id: string | null | undefined;
  title: string | null | undefined;
  due: string | null | undefined;
  status: string | null | undefined;
};

type DataResponse = {
  ok: boolean; accounts: string[];
  events: EventItem[];
  tasks: TaskItem[];
  tasklist: { id: string | null | undefined; title: string | null | undefined } | null;
  error?: string;
};

export default function DashboardPage() {
  const [data, setData] = useState<DataResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch("/api/google/data", { cache: "no-store" });
        const payload = (await response.json()) as DataResponse;
        if (!response.ok) {
          setError(payload.error ?? "Unable to load Google data.");
          return;
        }
        setData(payload);
      } catch (err) {
        setError("Unable to reach the Google data endpoint.");
      }
    };
    void load();
  }, []);

  return (
    <main style={{ padding: "2rem", fontFamily: "system-ui, sans-serif" }}>
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
        }}
      >
        <h1>Google Overview</h1>
        <a
          href="/settings/calendars"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.5rem",
            padding: "0.4rem 0.8rem",
            borderRadius: "999px",
            border: "1px solid #d0d7de",
            color: "#111827",
            textDecoration: "none",
            fontSize: "0.9rem",
          }}
        >
          <span aria-hidden="true">⚙️</span>
          Settings
        </a>
      </header>
      <p>
        {data?.accounts.join(" · ")}{" "}
        <a href="/auth/connect">Connect personal Google</a>{" "}
        {data && <a href="/api/auth/google/start?link=ministry">Link ministry Google</a>}
        {data && <form method="post" action="/api/auth/session"><button>Sign out</button></form>}
      </p>
      {error ? (
        <p style={{ color: "#b00020" }}>{error}</p>
      ) : null}
      {!error && !data ? <p>Loading…</p> : null}
      {data ? (
        <div style={{ display: "grid", gap: "2rem", marginTop: "1.5rem" }}>
          <section>
            <h2>Upcoming Events</h2>
            {data.events.length === 0 ? (
              <p>No upcoming events found.</p>
            ) : (
              <ul>
                {data.events.map((event) => (
                  <li key={event.id ?? event.summary ?? "event"}>
                    <strong>{event.summary ?? "Untitled event"}</strong>
                    <div>
                      {event.start ?? "No start"} → {event.end ?? "No end"}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2>
              Tasks{" "}
              {data.tasklist?.title ? (
                <span style={{ fontWeight: 400 }}>
                  ({data.tasklist.title})
                </span>
              ) : null}
            </h2>
            {data.tasks.length === 0 ? (
              <p>No open tasks found.</p>
            ) : (
              <ul>
                {data.tasks.map((task) => (
                  <li key={task.id ?? task.title ?? "task"}>
                    <strong>{task.title ?? "Untitled task"}</strong>
                    <div>
                      Status: {task.status ?? "unknown"}
                      {task.due ? ` · Due: ${task.due}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </main>
  );
}
