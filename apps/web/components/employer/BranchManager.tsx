"use client";
import { useEffect, useState } from "react";
export function BranchManager({ orgId }: { orgId: string }) {
  const [units, setUnits] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [kind, setKind] = useState("branch");
  const [message, setMessage] = useState("");
  async function load() { const data = await fetch("/api/employer-units?orgId=" + orgId).then((res) => res.json()).catch(() => ({ units: [] })); setUnits(data.units ?? []); }
  useEffect(() => { void load(); }, [orgId]);
  async function add(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/employer-units", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId, name, kind }) });
    setMessage(res.ok ? "Added." : "Could not add.");
    if (res.ok) { setName(""); await load(); }
  }
  async function remove(unitId: string) { await fetch("/api/employer-units?orgId=" + orgId + "&unitId=" + unitId, { method: "DELETE" }); await load(); }
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Branches and departments</h2>
      <form onSubmit={add} className="mt-2 grid gap-2 sm:grid-cols-[1fr_160px_auto]">
        <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Name" aria-label="Unit name" required />
        <select className="input" value={kind} onChange={(event) => setKind(event.target.value)} aria-label="Unit kind"><option value="branch">Branch</option><option value="department">Department</option><option value="team">Team</option><option value="cost_centre">Cost centre</option></select>
        <button className="btn btn-primary btn-sm" type="submit">Add</button>
      </form>
      <ul className="mt-3 space-y-1 text-sm">
        {units.map((unit) => <li key={unit.id} className="flex items-center justify-between"><span style={{ color: "var(--text-secondary)" }}>{unit.name} · {unit.kind}</span><button className="link text-xs" type="button" onClick={() => remove(unit.id)}>Remove</button></li>)}
        {units.length === 0 ? <li style={{ color: "var(--text-muted)" }}>No units yet.</li> : null}
      </ul>
      {message ? <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
    </section>
  );
}
