"use client";
import { useEffect, useState } from "react";
export function OfferChecks({ offerId }: { offerId: string }) {
  const [checks, setChecks] = useState<any[]>([]);
  async function load() { const data = await fetch("/api/employer-offers/checks?offerId=" + offerId).then((res) => res.json()).catch(() => ({ checks: [] })); setChecks(data.checks ?? []); }
  useEffect(() => { void load(); }, [offerId]);
  async function request(kind: string) { await fetch("/api/employer-offers/checks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ offerId, kind }) }); await load(); }
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-2">{["background", "reference", "qualification", "right_to_work"].map((kind) => <button key={kind} className="btn btn-secondary btn-sm" type="button" onClick={() => request(kind)}>Request {kind.replace("_", " ")}</button>)}</div>
      <ul className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{checks.map((check) => <li key={check.id}>{check.kind}: {check.status}</li>)}</ul>
    </div>
  );
}
