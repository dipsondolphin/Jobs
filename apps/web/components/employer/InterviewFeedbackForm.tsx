"use client";
import { useState } from "react";
export function InterviewFeedbackForm({ interviewId }: { interviewId: string }) {
  const [rating, setRating] = useState(4);
  const [strengths, setStrengths] = useState("");
  const [concerns, setConcerns] = useState("");
  const [recommendation, setRecommendation] = useState("yes");
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/employer-interviews/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ interviewId, rating, strengths, concerns, recommendation }) });
    setMessage(res.ok ? "Feedback saved." : "Could not save feedback.");
  }
  return (
    <form onSubmit={submit} className="mt-2 grid gap-2 rounded-lg border p-2" style={{ borderColor: "var(--border)" }}>
      <div className="flex gap-2">
        <select className="input w-24" value={rating} onChange={(event) => setRating(Number(event.target.value))} aria-label="Rating">{[1,2,3,4,5].map((value) => <option key={value} value={value}>{value} / 5</option>)}</select>
        <select className="input w-36" value={recommendation} onChange={(event) => setRecommendation(event.target.value)} aria-label="Recommendation"><option value="strong_yes">Strong yes</option><option value="yes">Yes</option><option value="no">No</option><option value="strong_no">Strong no</option></select>
      </div>
      <input className="input" value={strengths} onChange={(event) => setStrengths(event.target.value)} placeholder="Strengths" aria-label="Strengths" />
      <input className="input" value={concerns} onChange={(event) => setConcerns(event.target.value)} placeholder="Concerns" aria-label="Concerns" />
      <div className="flex items-center gap-2"><button className="btn btn-primary btn-sm" type="submit">Save feedback</button>{message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>
    </form>
  );
}
