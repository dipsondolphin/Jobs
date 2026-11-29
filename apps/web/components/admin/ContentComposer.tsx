"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function ContentComposer() {
  const router = useRouter();
  const [form, setForm] = useState({ slug: "", title: "", excerpt: "", body: "", category: "", author: "", seoTitle: "", seoDescription: "", publish: true });
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/admin-content", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ post: form }) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? "Post created." : data.detail ?? "Could not create post.");
    if (res.ok) router.refresh();
  }
  return (
    <form onSubmit={submit} className="card grid gap-2 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>New post</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="input" value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })} placeholder="slug" required />
        <input className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Title" required />
      </div>
      <input className="input" value={form.excerpt} onChange={(event) => setForm({ ...form, excerpt: event.target.value })} placeholder="Excerpt" />
      <textarea className="input h-40" value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} placeholder="Body" required />
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="input" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} placeholder="Category" />
        <input className="input" value={form.author} onChange={(event) => setForm({ ...form, author: event.target.value })} placeholder="Author" />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="input" value={form.seoTitle} onChange={(event) => setForm({ ...form, seoTitle: event.target.value })} placeholder="SEO title" />
        <input className="input" value={form.seoDescription} onChange={(event) => setForm({ ...form, seoDescription: event.target.value })} placeholder="SEO description" />
      </div>
      <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-secondary)" }}><input type="checkbox" checked={form.publish} onChange={(event) => setForm({ ...form, publish: event.target.checked })} /> Publish immediately</label>
      <div><button className="btn btn-primary btn-sm" type="submit">Create post</button>{message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>
    </form>
  );
}
