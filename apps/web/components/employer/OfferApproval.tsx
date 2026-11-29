"use client";
import { useState } from "react";
export function OfferApproval({ offerId }: { offerId: string }) {
  const [message, setMessage] = useState("");
  async function decide(approved: boolean) {
    const res = await fetch("/api/employer-offers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ offerId, approved }) });
    setMessage(res.ok ? (approved ? "Approved." : "Rejected.") : "Could not update.");
  }
  async function withdraw() {
    const res = await fetch("/api/employer-offers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ offerId, action: "withdraw" }) });
    setMessage(res.ok ? "Withdrawn." : "Could not withdraw.");
  }
  return <span className="flex items-center gap-2"><button className="btn btn-primary btn-sm" type="button" onClick={() => decide(true)}>Approve</button><button className="btn btn-secondary btn-sm" type="button" onClick={() => decide(false)}>Reject</button><button className="btn btn-secondary btn-sm" type="button" onClick={withdraw}>Withdraw</button>{message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</span>;
}
