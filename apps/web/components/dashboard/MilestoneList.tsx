"use client";

import { useState } from "react";
import { CheckCircle2, Circle } from "lucide-react";

interface Milestone { key: string; label: string; status: string; weight: number }

export function MilestoneList({ milestones, initialReadiness }: { milestones: Milestone[]; initialReadiness: number }) {
  const [items, setItems] = useState(milestones);
  const [readiness, setReadiness] = useState(initialReadiness);
  const [busy, setBusy] = useState<string | null>(null);

  async function complete(key: string) {
    setBusy(key);
    const res = await fetch("/api/actions/career/milestones/" + key + "/complete", {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}",
    });
    if (res.ok) {
      const data = await res.json();
      setItems((current) => current.map((m) => m.key === key ? { ...m, status: "completed" } : m));
      setReadiness(data.readiness ?? readiness);
    }
    setBusy(null);
  }

  return (
    <div>
      <div className="flex items-end justify-between">
        <p className="text-3xl font-semibold" style={{ color: "var(--brand-primary)" }}>{readiness}%</p>
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>{items.filter((m) => m.status === "completed").length} of {items.length} milestones</p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full" style={{ background: "var(--brand-light)" }}>
        <div className="h-full rounded-full transition-all" style={{ width: readiness + "%", background: "linear-gradient(90deg,#7c3aed,#4c1d95)" }} />
      </div>
      <ul className="mt-4 space-y-1.5">
        {items.map((milestone) => (
          <li key={milestone.key} className="flex items-center justify-between gap-2 rounded-md px-1 py-1.5">
            <span className="flex items-center gap-2 text-sm">
              {milestone.status === "completed"
                ? <CheckCircle2 size={16} style={{ color: "var(--color-success)" }} />
                : <Circle size={16} style={{ color: "var(--text-muted)" }} />}
              <span style={{ color: milestone.status === "completed" ? "var(--text-muted)" : "var(--text-primary)", textDecoration: milestone.status === "completed" ? "line-through" : "none" }}>
                {milestone.label}
              </span>
            </span>
            {milestone.status !== "completed" ? (
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy === milestone.key} onClick={() => complete(milestone.key)}>
                {busy === milestone.key ? "…" : "Mark done"}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px]" style={{ color: "var(--text-muted)" }}>
        Readiness is the weighted share of completed milestones — a preparation indicator, never a judgement of employability.
      </p>
    </div>
  );
}
