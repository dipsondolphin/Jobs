"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface ExternalApplication { id: string; company: string; title: string; status: string; applied_at: string }

export default function ExternalApplicationsPage() {
  const [items, setItems] = useState<ExternalApplication[]>([]);
  const [form, setForm] = useState({ company: "", title: "", url: "", status: "applied" });
  const [error, setError] = useState("");

  async function load() {
    const data = await fetch("/api/app/external").then((res) => res.json()).catch(() => ({ applications: [] }));
    setItems(data.applications ?? []);
  }
  useEffect(() => { void load(); }, []);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const res = await fetch("/api/app/external", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...form, url: form.url || undefined }) });
    if (res.ok) { setForm({ company: "", title: "", url: "", status: "applied" }); await load(); }
    else setError((await res.json().catch(() => ({}))).detail ?? "Could not save.");
  }

  return (
    <div className="container-page max-w-3xl py-8">
      <Link href="/applications" className="text-xs link">← Applications</Link>
      <h1 className="mt-2 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>External applications</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Track roles you applied to outside Dexxa in one place.</p>
      <form onSubmit={add} className="card mt-4 grid gap-2 p-4 sm:grid-cols-2">
        <input required className="input" placeholder="Company" value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} />
        <input required className="input" placeholder="Job title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
        <input className="input" placeholder="https://…" value={form.url} onChange={(event) => setForm({ ...form, url: event.target.value })} />
        <select className="input" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
          {["applied", "screening", "interview", "offer", "rejected", "withdrawn"].map((status) => <option key={status} value={status}>{status}</option>)}
        </select>
        <div className="sm:col-span-2"><button className="btn btn-primary btn-sm" type="submit">Add application</button>{error ? <span className="ml-2 text-xs" style={{ color: "var(--color-danger)" }}>{error}</span> : null}</div>
      </form>
      <div className="mt-4 space-y-2">
        {items.map((item) => (
          <div key={item.id} className="card flex items-center justify-between p-3 text-sm">
            <span style={{ color: "var(--text-primary)" }}>{item.title} · {item.company}</span>
            <span className="badge">{item.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
