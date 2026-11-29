"use client";
import { useState } from "react";
const KINDS: Array<[string, string]> = [["analytics", "Product analytics"], ["marketing", "Marketing emails"], ["cookies", "Non-essential cookies"], ["talent_pool", "Talent pool"], ["ai_processing", "AI processing"]];
export function PrivacyManager() {
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [type, setType] = useState("access");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState("");
  async function toggle(kind: string, granted: boolean) {
    setConsents({ ...consents, [kind]: granted });
    const res = await fetch("/api/privacy/consent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, version: "2026-11", granted }) });
    setMessage(res.ok ? "Preference saved." : "Could not save preference.");
  }
  async function submitDsar(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/privacy/dsar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type, notes }) });
    setMessage(res.ok ? "Request submitted." : "Could not submit request.");
  }
  return (
    <div className="mt-5 grid gap-4">
      <section className="card p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Consent preferences</h2>
        <ul className="mt-3 space-y-2">{KINDS.map(([kind, label]) => <li key={kind} className="flex items-center justify-between text-sm"><span style={{ color: "var(--text-secondary)" }}>{label}</span><input type="checkbox" checked={Boolean(consents[kind])} onChange={(event) => toggle(kind, event.target.checked)} aria-label={label} /></li>)}</ul>
      </section>
      <form onSubmit={submitDsar} className="card grid gap-2 p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Data request</h2>
        <select className="input" value={type} onChange={(event) => setType(event.target.value)} aria-label="Request type"><option value="access">Access my data</option><option value="erasure">Erase my data</option><option value="portability">Port my data</option><option value="correction">Correct my data</option><option value="restriction">Restrict processing</option></select>
        <textarea className="input h-24" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Additional details" aria-label="Details" />
        <div><button className="btn btn-primary btn-sm" type="submit">Submit request</button>{message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>
      </form>
    </div>
  );
}
