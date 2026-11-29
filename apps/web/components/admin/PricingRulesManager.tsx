"use client";
import { useEffect, useState } from "react";
export function PricingRulesManager() {
  const [rules, setRules] = useState<any[]>([]);
  const [form, setForm] = useState({ code: "starter", name: "Starter", amount: 50000, currency: "NGN", unit: "month", priority: 0, segment: "" });
  const [message, setMessage] = useState("");
  async function load() { const data = await fetch("/api/admin-pricing").then((res) => res.json()).catch(() => ({ rules: [] })); setRules(data.rules ?? []); }
  useEffect(() => { void load(); }, []);
  async function act(action: string, id: string, approved?: boolean) {
    const res = await fetch("/api/admin-pricing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, id, approved }) });
    setMessage(res.ok ? "Updated." : "Action failed.");
    await load();
  }
  async function create(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/admin-pricing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "create", rule: { ...form, country: "NG", segment: form.segment || undefined } }) });
    setMessage(res.ok ? "Draft created." : "Could not create.");
    if (res.ok) await load();
  }
  return (
    <div className="mt-5">
      <form onSubmit={create} className="card grid gap-2 p-4 sm:grid-cols-[120px_1fr_100px_100px_120px_auto]">
        <input className="input" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} placeholder="Code" aria-label="Code" />
        <input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Name" aria-label="Name" />
        <input className="input" type="number" value={form.amount} onChange={(event) => setForm({ ...form, amount: Number(event.target.value) })} aria-label="Amount" />
        <input className="input" value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} aria-label="Unit" />
        <input className="input" value={form.segment} onChange={(event) => setForm({ ...form, segment: event.target.value })} placeholder="Segment" aria-label="Segment" />
        <button className="btn btn-primary btn-sm" type="submit">Create draft</button>
      </form>
      {message ? <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
      <div className="card mt-4 overflow-x-auto">
        <table className="table-base">
          <caption className="sr-only">Pricing rules</caption>
          <thead><tr><th>Code</th><th>V</th><th>Amount</th><th>Priority</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{rules.map((rule) => <tr key={rule.id}><td>{rule.code}</td><td>{rule.version}</td><td>{rule.currency} {rule.amount}/{rule.unit}</td><td>{rule.priority}</td><td>{rule.approval_status}{rule.active ? " · active" : ""}</td><td><span className="flex gap-1">{rule.approval_status === "pending" ? <><button className="btn btn-primary btn-sm" type="button" onClick={() => act("decision", rule.id, true)}>Approve</button><button className="btn btn-secondary btn-sm" type="button" onClick={() => act("decision", rule.id, false)}>Reject</button></> : null}<button className="btn btn-secondary btn-sm" type="button" onClick={() => act("rollback", rule.id)}>Rollback</button></span></td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
