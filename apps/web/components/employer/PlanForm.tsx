"use client";
import { useState } from "react";
export function PlanForm() {
  const [name, setName] = useState("");
  const [stages, setStages] = useState("Screen, Technical, Values");
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/employer-interview-plans", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, stages: stages.split(",").map((stage) => stage.trim()).filter(Boolean) }) });
    setMessage(res.ok ? "Plan created." : "Could not create plan.");
  }
  return (
    <form onSubmit={submit} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Plan name" aria-label="Plan name" required />
      <input className="input" value={stages} onChange={(event) => setStages(event.target.value)} placeholder="Stages, comma separated" aria-label="Stages" />
      <button className="btn btn-secondary btn-sm" type="submit">Create plan</button>
      {message ? <span className="text-xs sm:col-span-3" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </form>
  );
}
