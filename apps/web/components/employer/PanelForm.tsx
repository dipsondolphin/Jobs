"use client";
import { useState } from "react";
export function PanelForm({ interviewId }: { interviewId: string }) {
  const [ids, setIds] = useState("");
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/employer-interviews/panel", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ interviewId, interviewerIds: ids.split(",").map((id) => id.trim()).filter(Boolean) }) });
    setMessage(res.ok ? "Panel saved." : "Could not save panel.");
  }
  return (
    <form onSubmit={submit} className="mt-2 flex flex-wrap gap-2">
      <input className="input flex-1" value={ids} onChange={(event) => setIds(event.target.value)} placeholder="Interviewer IDs, comma separated" aria-label="Panel interviewer IDs" />
      <button className="btn btn-secondary btn-sm" type="submit">Save panel</button>
      {message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </form>
  );
}
