"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function AdCampaignForm({ jobs }: { jobs: any[] }) {
  const router = useRouter();
  const [form, setForm] = useState({ jobId: jobs[0]?.id ?? "", name: "", headline: "", budget: 50000, cpc: 150 });
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/employer-ads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
    setMessage(res.ok ? "Campaign launched." : "Could not create campaign.");
    if (res.ok) router.refresh();
  }
  return (
    <form onSubmit={submit} className="card grid gap-2 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>New sponsored campaign</h2>
      <select className="input" value={form.jobId} onChange={(event) => setForm({ ...form, jobId: event.target.value })} aria-label="Job" required>{jobs.map((job) => <option key={job.id} value={job.id}>{job.title}</option>)}</select>
      <div className="grid gap-2 sm:grid-cols-2"><input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Campaign name" required /><input className="input" value={form.headline} onChange={(event) => setForm({ ...form, headline: event.target.value })} placeholder="Headline" /></div>
      <div className="grid gap-2 sm:grid-cols-2"><input className="input" type="number" value={form.budget} onChange={(event) => setForm({ ...form, budget: Number(event.target.value) })} aria-label="Budget" /><input className="input" type="number" value={form.cpc} onChange={(event) => setForm({ ...form, cpc: Number(event.target.value) })} aria-label="Cost per click" /></div>
      <div><button className="btn btn-primary btn-sm" type="submit" disabled={jobs.length === 0}>Launch campaign</button>{message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>
      {jobs.length === 0 ? <p className="text-xs" style={{ color: "var(--text-muted)" }}>Publish a job before creating a campaign.</p> : null}
    </form>
  );
}
