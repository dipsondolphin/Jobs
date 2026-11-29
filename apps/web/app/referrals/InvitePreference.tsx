"use client";

import { useState } from "react";

export function InvitePreference({ initial }: { initial: boolean }) {
  const [enabled, setEnabled] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    const next = !enabled;
    const res = await fetch("/api/actions/referrals/preferences", {
      method: "POST", headers: { "content-type": "application/json", "x-dexxa-method": "PUT" },
      body: JSON.stringify({ invitationsEnabled: next }),
    });
    if (res.ok) setEnabled(next);
    setBusy(false);
  }

  return (
    <label className="mt-3 flex items-center gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
      <input type="checkbox" checked={enabled} disabled={busy} onChange={toggle} />
      Allow invitations from this account
    </label>
  );
}
