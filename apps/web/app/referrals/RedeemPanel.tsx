"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function RedeemPanel({ balance, pending }: { balance: number; pending: boolean }) {
  const router = useRouter();
  const [points, setPoints] = useState(100);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function redeem(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const res = await fetch("/api/actions/referrals/redeem", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ points }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) { setMessage("Redemption requested. An administrator will review it."); router.refresh(); }
    else setMessage(data.detail ?? "Could not request a redemption.");
    setBusy(false);
  }

  return (
    <div>
      <p className="text-sm" style={{ color: "var(--text-secondary)" }}>Balance: <strong>{balance}</strong> points · minimum 10</p>
      {pending ? <p className="mt-1 text-xs" style={{ color: "var(--color-warning)" }}>A redemption request is already awaiting review.</p> : (
        <form onSubmit={redeem} className="mt-2 flex gap-2">
          <input type="number" min={10} max={balance || 10} value={points} onChange={(e) => setPoints(Number(e.target.value))} className="input h-9 w-32 text-sm" aria-label="Points to redeem" />
          <button className="btn btn-secondary btn-sm" disabled={busy || balance < 10}>{busy ? "…" : "Redeem"}</button>
        </form>
      )}
      {message ? <p className="mt-1 text-xs" role="status" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
    </div>
  );
}
