"use client";
import { useState } from "react";
export function RegisterButton({ eventId }: { eventId: string }) {
  const [message, setMessage] = useState("");
  async function register() {
    const res = await fetch("/api/events/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId }) });
    setMessage(res.ok ? "Registered." : "Sign in or try again.");
  }
  return <div className="mt-3"><button className="btn btn-primary btn-sm" type="button" onClick={register}>Register</button>{message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>;
}
