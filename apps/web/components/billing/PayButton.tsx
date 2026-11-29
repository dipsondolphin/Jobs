"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function PayButton({ invoiceId }: { invoiceId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function pay() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/actions/billing/payments/intent", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ invoiceId }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.checkoutUrl) router.push(data.checkoutUrl);
    else { setError(data.detail ?? "Could not start checkout"); setBusy(false); }
  }

  return (
    <span className="inline-flex flex-col items-end">
      <button type="button" className="btn btn-primary btn-sm" onClick={pay} disabled={busy}>{busy ? "…" : "Pay"}</button>
      {error ? <span className="text-[11px]" style={{ color: "var(--color-danger)" }}>{error}</span> : null}
    </span>
  );
}
