"use client";
import { useState } from "react";
export function ReviewActions({ reviewId }: { reviewId: string }) {
  const [count, setCount] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  async function helpful() {
    const res = await fetch("/api/reviews/helpful", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reviewId }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) { setCount(data.helpful); setMessage("Thanks for voting."); } else setMessage("Sign in to vote.");
  }
  async function report() {
    const reason = window.prompt("Why are you reporting this review?");
    if (!reason) return;
    const res = await fetch("/api/reviews/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reviewId, reason }) });
    setMessage(res.ok ? "Reported." : "Sign in to report.");
  }
  return (
    <div className="mt-2 flex items-center gap-3 text-xs">
      <button type="button" className="link" onClick={helpful}>Helpful{count !== null ? " (" + count + ")" : ""}</button>
      <button type="button" className="link" onClick={report}>Report</button>
      {message ? <span style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </div>
  );
}
