"use client";
import { useEffect, useState } from "react";
export function MediaLibrary() {
  const [media, setMedia] = useState<any[]>([]);
  async function load() { const data = await fetch("/api/admin-media").then((res) => res.json()).catch(() => ({ media: [] })); setMedia(data.media ?? []); }
  useEffect(() => { void load(); }, []);
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    const up = await fetch("/api/media/upload", { method: "POST", body: form });
    const data = await up.json().catch(() => ({}));
    if (!up.ok) return;
    await fetch("/api/admin-media", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: data.url, name: file.name }) });
    await load();
  }
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Media library</h2>
      <input className="mt-2 text-sm" type="file" accept="image/*" onChange={upload} aria-label="Upload media" />
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {media.map((item) => <a key={item.id} href={item.url} target="_blank" rel="noreferrer" className="block rounded border p-2 text-xs" style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}>{item.name ?? item.url}</a>)}
        {media.length === 0 ? <p className="text-sm" style={{ color: "var(--text-muted)" }}>No media uploaded.</p> : null}
      </div>
    </section>
  );
}
