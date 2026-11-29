"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function PipelineActions({ applicationId, status }: { applicationId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function move(next: string) {
    setBusy(true);
    await fetch("/api/actions/applications/" + applicationId + "/status", {
      method: "POST",
      headers: { "content-type": "application/json", "x-dexxa-method": "PATCH" },
      body: JSON.stringify({ status: next }),
    });
    router.refresh();
    setBusy(false);
  }

  const options = status === "submitted" ? [["shortlisted", "Shortlist"], ["screening", "Screen"], ["rejected", "Reject"]]
    : status === "screening" ? [["shortlisted", "Shortlist"], ["rejected", "Reject"]]
    : status === "shortlisted" ? [["interview", "Interview"], ["rejected", "Reject"]]
    : status === "interview" ? [["offer", "Offer"], ["rejected", "Reject"]]
    : [];

  if (options.length === 0) return <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>No actions</span>;

  return (
    <div className="flex flex-wrap gap-1">
      {options.map(([value, label]) => (
        <button key={value} type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => move(value)}>{label}</button>
      ))}
    </div>
  );
}
