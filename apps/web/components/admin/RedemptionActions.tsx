"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function RedemptionActions({ id }: { id: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  async function review(approve: boolean) {
    const res = await fetch("/api/admin-partner", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redemptionId: id, approve }) });
    setMessage(res.ok ? (approve ? "Approved." : "Rejected.") : "Action failed.");
    if (res.ok) router.refresh();
  }
  return <div className="flex items-center justify-end gap-1"><button type="button" className="btn btn-secondary btn-sm" onClick={() => review(false)}>Reject</button><button type="button" className="btn btn-primary btn-sm" onClick={() => review(true)}>Approve</button>{message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>;
}
