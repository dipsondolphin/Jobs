"use client";
import { useState } from "react";
export function EventProgramme({ eventId }: { eventId: string }) {
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [booth, setBooth] = useState("");
  const [attendee, setAttendee] = useState("");
  const [message, setMessage] = useState("");
  async function action(payload: any) {
    const res = await fetch("/api/employer-event-programme", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId, ...payload }) });
    setMessage(res.ok ? "Saved." : "Could not save.");
  }
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <input className="input w-40" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Session title" aria-label="Session title" />
      <input className="input w-44" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} aria-label="Session start" />
      <button className="btn btn-secondary btn-sm" type="button" onClick={() => action({ action: "session", title, startsAt: new Date(startsAt).toISOString() })}>Add session</button>
      <input className="input w-40" value={booth} onChange={(event) => setBooth(event.target.value)} placeholder="Booth name" aria-label="Booth name" />
      <button className="btn btn-secondary btn-sm" type="button" onClick={() => action({ action: "booth", name: booth })}>Add booth</button>
      <input className="input w-40" value={attendee} onChange={(event) => setAttendee(event.target.value)} placeholder="Attendee user ID" aria-label="Attendee user ID" />
      <button className="btn btn-secondary btn-sm" type="button" onClick={() => action({ action: "checkin", userId: attendee })}>Check in</button>
      {message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </div>
  );
}
