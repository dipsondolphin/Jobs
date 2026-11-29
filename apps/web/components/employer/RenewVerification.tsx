"use client";
import { useState } from "react";
export function RenewVerification({ orgId }: { orgId: string }) {
  const [message, setMessage] = useState("");
  async function renew() {
    const res = await fetch("/api/employer-verification-renew", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId }) });
    setMessage(res.ok ? "Renewal submitted for review." : "Could not renew.");
  }
  return <div className="mt-4"><button className="btn btn-secondary btn-sm" type="button" onClick={renew}>Renew verification</button>{message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>;
}
