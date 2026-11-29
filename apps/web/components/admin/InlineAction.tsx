"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function InlineAction({ path, method = "POST", body, label, tone = "secondary", confirmText }: {
  path: string; method?: "POST" | "PATCH" | "DELETE"; body?: unknown; label: string;
  tone?: "primary" | "secondary" | "danger"; confirmText?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/actions/" + path, {
      method: "POST",
      headers: { "content-type": "application/json", "x-dexxa-method": method },
      body: JSON.stringify(body ?? {}),
    });
    if (res.ok) router.refresh();
    else {
      const data = await res.json().catch(() => ({}));
      setError(data.detail ?? "Action failed");
    }
    setBusy(false);
  }

  return (
    <span className="inline-flex flex-col items-start">
      <button type="button" className={"btn btn-" + tone + " btn-sm"} onClick={run} disabled={busy}>{busy ? "…" : label}</button>
      {error ? <span className="mt-0.5 text-[11px]" style={{ color: "var(--color-danger)" }}>{error}</span> : null}
    </span>
  );
}
