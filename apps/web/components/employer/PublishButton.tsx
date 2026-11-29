"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function PublishButton({ jobId, status }: { jobId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function publish() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/actions/jobs/" + jobId + "/publish", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    if (res.ok) router.refresh();
    else {
      const data = await res.json().catch(() => ({}));
      setError(data.detail ?? "Could not publish");
    }
    setBusy(false);
  }

  if (status === "published") return <span className="badge badge-success">Published</span>;

  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" className="btn btn-primary btn-sm" onClick={publish} disabled={busy || status === "closed"}>
        {busy ? "Publishing…" : "Publish"}
      </button>
      {error ? <span className="text-[11px]" style={{ color: "var(--color-danger)" }}>{error}</span> : null}
    </div>
  );
}
