"use client";

import { useState } from "react";

export function AskQuestion({ jobId }: { jobId: string }) {
  const [question, setQuestion] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (question.trim().length < 5) { setMessage("Please write a longer question."); return; }
    const res = await fetch("/api/job-question", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jobId, question }) });
    if (res.ok) { setQuestion(""); setMessage("Question submitted for the employer to answer."); }
    else setMessage("Sign in to ask the employer a question.");
  }

  return (
    <form onSubmit={submit} className="mt-3 flex gap-2">
      <input className="input flex-1" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask the employer a question…" aria-label="Your question" />
      <button type="submit" className="btn btn-primary btn-sm">Ask</button>
      {message ? <span className="self-center text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </form>
  );
}
