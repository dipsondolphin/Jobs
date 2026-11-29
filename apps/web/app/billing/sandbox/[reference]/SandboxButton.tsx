"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function SandboxButton({ reference }: { reference: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function complete() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/sandbox/complete", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reference }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) { router.push("/billing"); router.refresh(); }
    else { setError(data.detail ?? "Sandbox settlement failed"); setBusy(false); }
  }

  return (
    <div>
      <button type="button" className="btn btn-primary" onClick={complete} disabled={busy}>{busy ? "Settling…" : "Complete sandbox payment"}</button>
      {error ? <p className="mt-2 text-xs" style={{ color: "var(--color-danger)" }}>{error}</p> : null}
    </div>
  );
}
