"use client";
import { useState } from "react";
export function InvitationActions({ invitationId }: { invitationId: string }) {
  const [done, setDone] = useState("");
  async function respond(action: "accept" | "decline") {
    const res = await fetch("/api/invitations/respond", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: invitationId, action }) });
    if (res.ok) setDone(action === "accept" ? "Accepted" : "Declined");
  }
  if (done) return <span className="text-xs" style={{ color: "var(--color-success)" }}>{done}</span>;
  return <span className="flex gap-2"><button className="btn btn-primary btn-sm" type="button" onClick={() => respond("accept")}>Accept</button><button className="btn btn-secondary btn-sm" type="button" onClick={() => respond("decline")}>Decline</button></span>;
}
