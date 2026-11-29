"use client";
import { useEffect, useState } from "react";
interface Session { id: string; created_at?: string; last_seen_at?: string; user_agent?: string; ip?: string }
export function SessionList() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [message, setMessage] = useState("");
  async function load() { const data = await fetch("/api/sessions").then((res) => res.json()).catch(() => ({ sessions: [] })); setSessions(data.sessions ?? []); }
  useEffect(() => { void load(); }, []);
  async function revoke(id: string) {
    const res = await fetch("/api/sessions?id=" + id, { method: "DELETE" });
    setMessage(res.ok ? "Session revoked." : "Could not revoke session.");
    await load();
  }
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Active sessions</h2>
      <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Devices signed in to your account. Revoke anything you do not recognise.</p>
      <ul className="mt-3 space-y-2">
        {sessions.map((session) => (
          <li key={session.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm" style={{ borderColor: "var(--border)" }}>
            <span style={{ color: "var(--text-secondary)" }}>{session.user_agent ?? "Unknown device"} · {session.ip ?? "—"}</span>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => revoke(session.id)}>Revoke</button>
          </li>
        ))}
        {sessions.length === 0 ? <li className="text-sm" style={{ color: "var(--text-muted)" }}>No active sessions.</li> : null}
      </ul>
      {message ? <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
    </section>
  );
}
