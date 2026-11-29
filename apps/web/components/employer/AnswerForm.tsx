"use client";

import { useState } from "react";

export function AnswerForm({ jobId, questionId }: { jobId: string; questionId: string }) {
  const [answer, setAnswer] = useState("");
  const [done, setDone] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/job-answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jobId, questionId, answer }) });
    if (res.ok) { setDone(true); setAnswer(""); }
  }
  if (done) return <p className="text-xs" style={{ color: "var(--color-success)" }}>Answered.</p>;
  return (
    <form onSubmit={submit} className="mt-2 flex gap-2">
      <input className="input flex-1" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Write an answer…" aria-label="Answer" />
      <button className="btn btn-primary btn-sm" type="submit">Send</button>
    </form>
  );
}
