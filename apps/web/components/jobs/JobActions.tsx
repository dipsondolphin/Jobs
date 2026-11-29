"use client";

import { useEffect, useState } from "react";

export function JobActions({ jobId }: { jobId: string }) {
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/saved-jobs").then((res) => res.json()).then((data) => setSaved((data.jobIds ?? []).includes(jobId))).catch(() => undefined);
  }, [jobId]);

  async function toggleSave() {
    const res = saved
      ? await fetch("/api/saved-jobs?jobId=" + jobId, { method: "DELETE" })
      : await fetch("/api/saved-jobs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jobId }) });
    if (res.ok) { setSaved(!saved); setMessage(saved ? "Removed from saved jobs." : "Saved."); }
    else setMessage("Sign in to save jobs.");
  }

  async function share() {
    const url = window.location.href;
    try { if (navigator.share) await navigator.share({ title: document.title, url }); else { await navigator.clipboard.writeText(url); setMessage("Link copied."); } }
    catch { setMessage("Could not share."); }
  }

  async function report() {
    const reason = window.prompt("Report this vacancy — reason (misleading, discrimination, fraud, duplicate, other):", "misleading");
    if (!reason) return;
    const res = await fetch("/api/report-job", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jobId, reason: ["misleading","discrimination","fraud","duplicate","other"].includes(reason) ? reason : "other" }) });
    setMessage(res.ok ? "Report submitted." : "Could not submit report.");
  }

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <button type="button" className="btn btn-secondary btn-sm" onClick={toggleSave}>{saved ? "Saved" : "Save job"}</button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={share}>Share</button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={report}>Report</button>
      {message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </div>
  );
}
