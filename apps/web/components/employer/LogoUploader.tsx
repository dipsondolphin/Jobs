"use client";
import { useState } from "react";
export function LogoUploader({ orgId, field = "logoUrl", label = "Logo" }: { orgId: string; field?: "logoUrl" | "coverImageUrl"; label?: string }) {
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState("");
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setMessage("Uploading…");
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/media/upload", { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMessage(data.detail ?? "Upload failed"); return; }
    const patchRes = await fetch("/api/employer-branding", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId, patch: { [field]: data.url } }) });
    if (patchRes.ok) { setUrl(data.url); setMessage("Uploaded and saved (" + data.width + "×" + data.height + ")."); }
    else setMessage("Uploaded but could not save.");
  }
  return (
    <div className="text-sm" style={{ color: "var(--text-secondary)" }}>
      <span>{label}</span>
      <div className="mt-1 flex items-center gap-3">
        <input type="file" accept="image/*" onChange={upload} aria-label={"Upload " + label} />
        {url ? <img src={url} alt="" width={48} height={48} className="rounded" /> : null}
      </div>
      {message ? <p className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
    </div>
  );
}
