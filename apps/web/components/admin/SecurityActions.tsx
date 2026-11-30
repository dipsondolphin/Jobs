"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function SecurityActions({ id, kind, status, acknowledged = false }: { id: string; kind: "incident" | "dsar"; status: string; acknowledged?: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  async function run(action: string) {
    const res = await fetch("/api/admin-security", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, action }) });
    setMessage(res.ok ? "Updated." : "Action failed.");
    if (res.ok) router.refresh();
  }
  if (kind === "incident") {
    return (
      <div className="flex items-center justify-end gap-1">
        {!acknowledged && status !== "resolved" ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => run("incident-ack")}>Acknowledge</button> : null}
        {status !== "resolved" ? <button type="button" className="btn btn-primary btn-sm" onClick={() => run("incident-resolve")}>Resolve</button> : null}
        {message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
      </div>
    );
  }
  return status === "open" ? <button type="button" className="btn btn-primary btn-sm" onClick={() => run("dsar-complete")}>Complete</button> : <span className="text-xs" style={{ color: "var(--text-muted)" }}>{status}</span>;
}
