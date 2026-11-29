"use client";

import { useState } from "react";

export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState("busy");
    const res = await fetch("/api/newsletter", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) { setState("done"); setMessage("You are subscribed."); }
    else { setState("error"); setMessage(data.detail ?? "Subscription failed."); }
  }

  return (
    <form onSubmit={submit} className="card p-5">
      <label htmlFor="newsletter-email" className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>Email address</label>
      <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>By subscribing you consent to receive the Dexxa newsletter. Unsubscribe anytime.</p>
      <div className="mt-3 flex gap-2">
        <input id="newsletter-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="input flex-1" placeholder="you@example.com" disabled={state === "busy" || state === "done"} />
        <button type="submit" className="btn btn-primary" disabled={state === "busy" || state === "done"}>{state === "busy" ? "…" : state === "done" ? "Subscribed" : "Subscribe"}</button>
      </div>
      {message ? <p className="mt-2 text-xs" style={{ color: state === "error" ? "var(--color-danger)" : "var(--color-success)" }}>{message}</p> : null}
    </form>
  );
}
