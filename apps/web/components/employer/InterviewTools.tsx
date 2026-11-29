"use client";
import { useState } from "react";
export function SlotForm() {
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/employer-interviews", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString() }) });
    setMessage(res.ok ? "Slot published." : "Could not publish slot.");
  }
  return (
    <form onSubmit={submit} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <input className="input" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} aria-label="Slot start" required />
      <input className="input" type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} aria-label="Slot end" required />
      <button className="btn btn-primary btn-sm" type="submit">Publish slot</button>
      {message ? <span className="text-xs sm:col-span-3" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </form>
  );
}

export function RescheduleForm({ interviewId }: { interviewId: string }) {
  const [scheduledAt, setScheduledAt] = useState("");
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/employer-interviews", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "reschedule", interviewId, scheduledAt: new Date(scheduledAt).toISOString() }) });
    setMessage(res.ok ? "Rescheduled." : "Could not reschedule.");
  }
  return (
    <form onSubmit={submit} className="mt-2 flex flex-wrap items-center gap-2">
      <input className="input w-56" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} aria-label="New interview time" required />
      <button className="btn btn-secondary btn-sm" type="submit">Reschedule</button>
      {message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </form>
  );
}
