"use client";
import { useEffect, useState } from "react";
interface Achievement { id: string; kind: string; title: string; organisation?: string; year?: number; verified: boolean }
export function AchievementsManager() {
  const [items, setItems] = useState<Achievement[]>([]);
  const [form, setForm] = useState({ kind: "project", title: "", organisation: "", year: new Date().getFullYear() });
  const [message, setMessage] = useState("");
  async function load() { const data = await fetch("/api/student/achievements").then((res) => res.json()).catch(() => ({ achievements: [] })); setItems(data.achievements ?? []); }
  useEffect(() => { void load(); }, []);
  async function add(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/student/achievements", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
    setMessage(res.ok ? "Added." : "Could not add.");
    if (res.ok) { setForm({ ...form, title: "", organisation: "" }); await load(); }
  }
  async function remove(id: string) { await fetch("/api/student/achievements?id=" + id, { method: "DELETE" }); await load(); }
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Projects, internships and awards</h2>
      <form onSubmit={add} className="mt-3 grid gap-2 sm:grid-cols-[140px_1fr_1fr_90px_auto]">
        <select className="input" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })} aria-label="Kind"><option value="project">Project</option><option value="internship">Internship</option><option value="achievement">Award</option><option value="certification">Certification</option><option value="extracurricular">Extracurricular</option></select>
        <input className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Title" aria-label="Title" required />
        <input className="input" value={form.organisation} onChange={(event) => setForm({ ...form, organisation: event.target.value })} placeholder="Organisation" aria-label="Organisation" />
        <input className="input" type="number" value={form.year} onChange={(event) => setForm({ ...form, year: Number(event.target.value) })} aria-label="Year" />
        <button className="btn btn-primary btn-sm" type="submit">Add</button>
      </form>
      {message ? <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.id} className="flex items-center justify-between rounded-lg border p-2 text-sm" style={{ borderColor: "var(--border)" }}>
            <span style={{ color: "var(--text-secondary)" }}>{item.title} · {item.kind}{item.organisation ? " · " + item.organisation : ""}{item.verified ? " · verified" : ""}</span>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => remove(item.id)}>Remove</button>
          </li>
        ))}
        {items.length === 0 ? <li className="text-sm" style={{ color: "var(--text-muted)" }}>Nothing added yet.</li> : null}
      </ul>
    </section>
  );
}
