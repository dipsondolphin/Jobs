"use client";
import { useState } from "react";
export function DomainVerification({ orgId }: { orgId: string }) {
  const [domain, setDomain] = useState("");
  const [record, setRecord] = useState("");
  const [message, setMessage] = useState("");
  async function start(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/employer-domain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId, domain }) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? "Add the TXT record, then check." : data.detail ?? "Could not start verification.");
    if (data.recordValue) setRecord(data.recordName + " = " + data.recordValue);
  }
  async function check() {
    const res = await fetch("/api/employer-domain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId, action: "check" }) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? (data.verified ? "Domain verified." : "TXT record not found yet.") : data.detail ?? "Could not check.");
  }
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Domain verification</h2>
      <form onSubmit={start} className="mt-2 flex gap-2">
        <input className="input flex-1" value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="company.com" aria-label="Company domain" required />
        <button className="btn btn-secondary btn-sm" type="submit">Start</button>
        <button className="btn btn-primary btn-sm" type="button" onClick={check}>Check</button>
      </form>
      {record ? <p className="mt-2 break-all text-xs" style={{ color: "var(--text-secondary)" }}>TXT: {record}</p> : null}
      {message ? <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
    </section>
  );
}
