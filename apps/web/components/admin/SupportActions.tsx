"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function SupportActions({ ticketId, status }: { ticketId: string; status: string }) {
  const router = useRouter();
  const [reply, setReply] = useState("");
  const [message, setMessage] = useState("");
  async function call(action: string, extra: Record<string, unknown> = {}) {
    const res = await fetch("/api/admin-support", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticketId, action, ...extra }) });
    setMessage(res.ok ? "Updated." : "Action failed.");
    if (res.ok) { setReply(""); router.refresh(); }
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {status !== "resolved" ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => call("status", { status: "resolved" })}>Resolve</button> : null}
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => call("assign")}>Assign me</button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => call("escalate")}>Escalate</button>
      <details className="relative"><summary className="btn btn-primary btn-sm cursor-pointer">Reply</summary><div className="absolute right-0 z-10 mt-1 w-64 rounded border bg-white p-2 shadow-lg" style={{ borderColor: "var(--border)" }}><textarea className="input h-20 w-full" value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Reply to customer" /><button type="button" className="btn btn-primary btn-sm mt-1" onClick={() => call("reply", { body: reply })}>Send reply</button></div></details>
      {message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </div>
  );
}
