"use client";
import { useState } from "react";
export function ReviewForm({ orgId }: { orgId: string }) {
  const [form, setForm] = useState({ title: "", body: "", overallRating: 4, employmentStatus: "interviewed", interviewDifficulty: "average", interviewOutcome: "no_response" });
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/reviews", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId, review: form }) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? "Review submitted for moderation." : data.detail ?? "Could not submit review.");
  }
  return (
    <form onSubmit={submit} className="card mt-4 grid gap-2 p-4">
      <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Write a review</h3>
      <input className="input" placeholder="Title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
      <textarea className="input h-24" placeholder="Your experience" value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} required />
      <div className="flex flex-wrap gap-2">
        <select className="input w-auto" value={form.overallRating} onChange={(event) => setForm({ ...form, overallRating: Number(event.target.value) })} aria-label="Overall rating">{[1,2,3,4,5].map((value) => <option key={value} value={value}>{value} / 5</option>)}</select>
        <select className="input w-auto" value={form.employmentStatus} onChange={(event) => setForm({ ...form, employmentStatus: event.target.value })} aria-label="Employment status"><option value="current">Current employee</option><option value="former">Former employee</option><option value="interviewed">Interviewed</option></select>
        <select className="input w-auto" value={form.interviewDifficulty} onChange={(event) => setForm({ ...form, interviewDifficulty: event.target.value })} aria-label="Interview difficulty"><option value="easy">Easy</option><option value="average">Average</option><option value="hard">Hard</option><option value="very_hard">Very hard</option></select>
      </div>
      <button className="btn btn-primary btn-sm" type="submit">Submit review</button>
      {message ? <p className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
    </form>
  );
}
