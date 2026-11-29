"use client";
import { useEffect, useState } from "react";
export function RatingConfigForm({ orgId }: { orgId: string }) {
  const [weights, setWeights] = useState({ workLifeBalance: 1, compensation: 1, management: 1, careerGrowth: 1 });
  const [minReviews, setMinReviews] = useState(3);
  const [message, setMessage] = useState("");
  useEffect(() => {
    fetch("/api/employer-review-config?orgId=" + orgId).then((res) => res.json()).then((data) => {
      if (data.weights) setWeights(data.weights);
      if (data.minReviews) setMinReviews(data.minReviews);
    }).catch(() => undefined);
  }, [orgId]);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/employer-review-config", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId, weights, minReviews }) });
    setMessage(res.ok ? "Saved." : "Could not save.");
  }
  return (
    <form onSubmit={save} className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Rating configuration</h2>
      <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Dimension weights shape the published weighted score. Minimum reviews gates the aggregate.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {Object.entries(weights).map(([key, value]) => (
          <label key={key} className="flex items-center justify-between gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
            {key}
            <input className="input w-20" type="number" min={0} max={5} step={0.5} value={value} onChange={(event) => setWeights({ ...weights, [key]: Number(event.target.value) })} />
          </label>
        ))}
        <label className="flex items-center justify-between gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>Minimum reviews
          <input className="input w-20" type="number" min={1} max={50} value={minReviews} onChange={(event) => setMinReviews(Number(event.target.value))} />
        </label>
      </div>
      <button className="btn btn-primary btn-sm mt-3" type="submit">Save configuration</button>
      {message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </form>
  );
}
