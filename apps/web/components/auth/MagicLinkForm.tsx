"use client";
import { useState } from "react";
export function MagicLinkForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [devToken, setDevToken] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/passwordless/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? "If that email exists, a sign-in link has been sent." : data.detail ?? "Could not send link.");
    if (data.devToken) setDevToken(data.devToken);
  }
  return (
    <form onSubmit={submit} className="mt-4 rounded-lg border p-4" style={{ borderColor: "var(--border)" }}>
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Passwordless sign-in</h2>
      <div className="mt-2 flex gap-2">
        <input className="input flex-1" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" aria-label="Email for sign-in link" required />
        <button className="btn btn-secondary btn-sm" type="submit">Email me a link</button>
      </div>
      {message ? <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
      {devToken ? <a className="link mt-1 block text-xs" href={"/login/magic?token=" + encodeURIComponent(devToken)}>Open development sign-in link</a> : null}
    </form>
  );
}
