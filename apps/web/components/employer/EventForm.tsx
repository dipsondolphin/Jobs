"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function EventForm() {
  const router = useRouter();
  const [form, setForm] = useState({ title: "", type: "job_fair", startsAt: "", location: "", virtualUrl: "", description: "", capacity: 100 });
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const body: any = { title: form.title, type: form.type, startsAt: new Date(form.startsAt).toISOString(), location: form.location || undefined, virtualUrl: form.virtualUrl || undefined, description: form.description || undefined, capacity: form.capacity || undefined };
    const res = await fetch("/api/employer-events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    setMessage(res.ok ? "Event published." : "Could not publish.");
    if (res.ok) router.refresh();
  }
  return (
    <form onSubmit={submit} className="card grid gap-2 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Create event</h2>
      <input className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Title" required />
      <div className="grid gap-2 sm:grid-cols-2">
        <select className="input" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} aria-label="Type"><option value="job_fair">Job fair</option><option value="webinar">Webinar</option><option value="campus">Campus</option><option value="meetup">Meetup</option></select>
        <input className="input" type="datetime-local" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} aria-label="Start" required />
      </div>
      <input className="input" value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} placeholder="Location" />
      <input className="input" value={form.virtualUrl} onChange={(event) => setForm({ ...form, virtualUrl: event.target.value })} placeholder="Virtual URL (optional)" />
      <textarea className="input h-24" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Description" />
      <input className="input" type="number" value={form.capacity} onChange={(event) => setForm({ ...form, capacity: Number(event.target.value) })} aria-label="Capacity" />
      <div><button className="btn btn-primary btn-sm" type="submit">Publish event</button>{message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>
    </form>
  );
}
