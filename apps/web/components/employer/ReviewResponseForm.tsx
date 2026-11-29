"use client";
import { useState } from "react";
export function ReviewResponseForm({ orgId, reviewId }: { orgId: string; reviewId: string }) {
  const [response, setResponse] = useState("");
  const [done, setDone] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/employer-review-response", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId, reviewId, response }) });
    if (res.ok) { setDone(true); setResponse(""); }
  }
  if (done) return <p className="text-xs" style={{ color: "var(--color-success)" }}>Response published.</p>;
  return (
    <form onSubmit={submit} className="mt-2 flex gap-2">
      <input className="input flex-1" value={response} onChange={(event) => setResponse(event.target.value)} placeholder="Reply publicly to this review…" aria-label="Response" />
      <button className="btn btn-primary btn-sm" type="submit">Respond</button>
    </form>
  );
}
