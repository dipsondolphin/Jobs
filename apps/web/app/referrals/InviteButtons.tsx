"use client";

import { useState } from "react";

const CHANNELS = [
  { value: "link", label: "Copy invitation" },
  { value: "email", label: "Email" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "telegram", label: "Telegram" },
  { value: "linkedin", label: "LinkedIn" },
];

export function InviteButtons() {
  const [message, setMessage] = useState("");

  async function invite(channel: string) {
    setMessage("");
    const res = await fetch("/api/actions/referrals/invite", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ channel }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      if (channel === "link" && data.link) { await navigator.clipboard.writeText(data.link).catch(() => undefined); setMessage("Invitation link copied."); }
      else setMessage("Invitation recorded for " + channel + ".");
    } else {
      setMessage(data.detail ?? "Could not create invitation.");
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {CHANNELS.map((channel) => (
          <button key={channel.value} type="button" className="btn btn-secondary btn-sm" onClick={() => invite(channel.value)}>{channel.label}</button>
        ))}
      </div>
      {message ? <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }} role="status">{message}</p> : null}
    </div>
  );
}
