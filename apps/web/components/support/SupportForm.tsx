"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function SupportForm() {
  const router = useRouter();
  const [form, setForm] = useState({ subject: "", message: "", category: "general" });
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/support/tickets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
    setMessage(res.ok ? "Ticket opened." : "Could not open ticket.");
    if (res.ok) { setForm({ subject: "", message: "", category: "general" }); router.refresh(); }
  }
  return (
    <form onSubmit={submit} className="card mt-5 grid gap-2 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Contact support</h2>
      <input className="input" value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} placeholder="Subject" required />
      <select className="input" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} aria-label="Category"><option value="general">General</option><option value="billing">Billing</option><option value="technical">Technical</option><option value="privacy">Privacy</option><option value="fraud">Fraud</option></select>
      <textarea className="input h-32" value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} placeholder="Describe the issue" required />
      <div><button className="btn btn-primary btn-sm" type="submit">Open ticket</button>{message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>
    </form>
  );
}
