"use client";
import { useState } from "react";
export function SubsidiaryManager({ org }: { org: any }) {
  const [entities, setEntities] = useState<any[]>(org.legal_entities ?? []);
  const [centres, setCentres] = useState<any[]>(org.cost_centres ?? []);
  const [entityName, setEntityName] = useState("");
  const [centreName, setCentreName] = useState("");
  const [message, setMessage] = useState("");
  async function save(patch: any) {
    const res = await fetch("/api/employer-branding", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId: org.id, patch }) });
    setMessage(res.ok ? "Saved." : "Could not save.");
  }
  async function addEntity(event: React.FormEvent) {
    event.preventDefault();
    const next = [...entities, { name: entityName }]; setEntities(next); setEntityName(""); await save({ legalEntities: next });
  }
  async function addCentre(event: React.FormEvent) {
    event.preventDefault();
    const next = [...centres, { name: centreName }]; setCentres(next); setCentreName(""); await save({ costCentres: next });
  }
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Subsidiaries and cost centres</h2>
      <form onSubmit={addEntity} className="mt-2 flex gap-2"><input className="input flex-1" value={entityName} onChange={(event) => setEntityName(event.target.value)} placeholder="Legal entity / subsidiary" aria-label="Legal entity" required /><button className="btn btn-secondary btn-sm" type="submit">Add entity</button></form>
      <ul className="mt-1 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{entities.map((entity) => <li key={entity.name}>{entity.name}</li>)}</ul>
      <form onSubmit={addCentre} className="mt-3 flex gap-2"><input className="input flex-1" value={centreName} onChange={(event) => setCentreName(event.target.value)} placeholder="Cost centre" aria-label="Cost centre" required /><button className="btn btn-secondary btn-sm" type="submit">Add cost centre</button></form>
      <ul className="mt-1 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{centres.map((centre) => <li key={centre.name}>{centre.name}</li>)}</ul>
      {message ? <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
    </section>
  );
}
