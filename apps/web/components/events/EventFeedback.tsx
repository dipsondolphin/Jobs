"use client";
import { useState } from "react";
export function EventFeedback({ eventId }: { eventId: string }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/events/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId, rating, comment }) });
    setMessage(res.ok ? "Thanks for the feedback." : "Register first to rate this event.");
  }
  return (
    <form onSubmit={submit} className="card mt-5 grid gap-2 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Rate this event</h2>
      <select className="input w-28" value={rating} onChange={(event) => setRating(Number(event.target.value))} aria-label="Rating">{[1,2,3,4,5].map((value) => <option key={value} value={value}>{value} / 5</option>)}</select>
      <input className="input" value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Comment (optional)" aria-label="Comment" />
      <div><button className="btn btn-secondary btn-sm" type="submit">Submit feedback</button>{message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>
    </form>
  );
}
