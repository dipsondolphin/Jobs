"use client";
import { useState } from "react";
export function PassportPrivacy({ initialVisibility, shareToken }: { initialVisibility: string; shareToken?: string | null }) {
  const [visibility, setVisibility] = useState(initialVisibility);
  const [message, setMessage] = useState("");
  async function save(next: string) {
    setVisibility(next);
    const res = await fetch("/api/student/passport", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ visibility: next }) });
    setMessage(res.ok ? "Saved." : "Could not save.");
  }
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Share and privacy</h2>
      <select className="input mt-2 w-48" value={visibility} onChange={(event) => save(event.target.value)} aria-label="Passport visibility">
        <option value="private">Private</option><option value="link">Anyone with link</option><option value="public">Public</option>
      </select>
      {shareToken ? <p className="mt-2 break-all text-xs" style={{ color: "var(--text-muted)" }}>Share link: /passport/{shareToken}</p> : null}
      <a className="btn btn-secondary btn-sm mt-3 inline-block" href="/api/student/passport/qr" target="_blank" rel="noreferrer">Open QR code</a>
      {message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </section>
  );
}
