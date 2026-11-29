"use client";
import { useEffect, useState } from "react";

interface Event { id: string; action: string; detail?: string; created_at: string; key_name: string; prefix: string }

export function AccessLog() {
  const [events, setEvents] = useState<Event[]>([]);
  useEffect(() => {
    fetch("/api/developer/access-log").then((res) => res.json()).then((data) => setEvents(data.events ?? [])).catch(() => undefined);
  }, []);
  return (
    <section className="card mt-5 overflow-hidden">
      <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Access log</h2></div>
      <table className="table-base">
        <caption className="sr-only">API key access log</caption>
        <thead><tr><th scope="col">When</th><th scope="col">Key</th><th scope="col">Action</th><th scope="col">IP</th></tr></thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id}>
              <td>{new Date(event.created_at).toLocaleString("en-GB")}</td>
              <td>{event.key_name} · <code>{event.prefix}…</code></td>
              <td>{event.action}</td>
              <td>{event.detail ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {events.length === 0 ? <p className="p-5 text-sm" style={{ color: "var(--text-muted)" }}>No API activity yet.</p> : null}
    </section>
  );
}
