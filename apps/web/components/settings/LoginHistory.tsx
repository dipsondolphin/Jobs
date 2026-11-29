"use client";
import { useEffect, useState } from "react";
export function LoginHistory() {
  const [events, setEvents] = useState<any[]>([]);
  useEffect(() => { fetch("/api/login-events").then((res) => res.json()).then((data) => setEvents(data.events ?? [])).catch(() => undefined); }, []);
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Recent sign-ins</h2>
      <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>
        {events.map((event) => <li key={event.id}>{new Date(event.created_at).toLocaleString("en-GB")} · {event.ip ?? "unknown IP"}{event.new_ip ? " · new device" : ""}</li>)}
        {events.length === 0 ? <li style={{ color: "var(--text-muted)" }}>No sign-ins recorded.</li> : null}
      </ul>
    </section>
  );
}
