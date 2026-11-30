"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CompanyLogo } from "@/components/Logo";
export function UniversityLogoRow({ id, name, slug, logoUrl }: { id: string; name: string; slug: string; logoUrl?: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    const form = new FormData();
    form.append("file", file);
    const up = await fetch("/api/media/upload", { method: "POST", body: form });
    const media = await up.json().catch(() => ({}));
    if (!up.ok) { setMessage("Upload failed."); setBusy(false); return; }
    const save = await fetch("/api/admin-university-logo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ universityId: id, logoUrl: media.url }) });
    setMessage(save.ok ? "Logo updated." : "Could not save logo.");
    setBusy(false);
    if (save.ok) router.refresh();
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b py-3" style={{ borderColor: "var(--border)" }}>
      <div className="flex items-center gap-3"><CompanyLogo name={name} logoUrl={logoUrl} size={40} /><div><p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>{name}</p><p className="text-xs" style={{ color: "var(--text-muted)" }}>/{slug}</p></div></div>
      <div className="flex items-center gap-2"><input type="file" accept="image/*" onChange={upload} disabled={busy} aria-label={"Upload logo for " + name} className="text-xs" />{message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>
    </li>
  );
}
