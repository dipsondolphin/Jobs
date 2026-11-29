"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function AssessmentBuilder({ templates }: { templates: any[] }) {
  const router = useRouter();
  const [form, setForm] = useState({ title: "", durationMinutes: 30, passScore: 60, questions: '[{"id":"q1","prompt":"Question?","type":"single","options":["A","B"],"answer":"A","points":1}]' });
  const [invite, setInvite] = useState({ applicationId: "", templateId: templates[0]?.id ?? "" });
  const [message, setMessage] = useState("");
  async function create(event: React.FormEvent) {
    event.preventDefault();
    let questions;
    try { questions = JSON.parse(form.questions); } catch { setMessage("Questions must be valid JSON."); return; }
    const res = await fetch("/api/employer-assessments/templates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...form, questions }) });
    setMessage(res.ok ? "Template created." : "Could not create template.");
    if (res.ok) router.refresh();
  }
  async function inviteCandidate(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/employer-assessments/attempts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(invite) });
    setMessage(res.ok ? "Candidate invited." : "Could not invite.");
    if (res.ok) router.refresh();
  }
  return (
    <div className="mt-5 grid gap-4">
      <form onSubmit={create} className="card grid gap-2 p-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>New template</h2>
        <input className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Title" required />
        <div className="grid gap-2 sm:grid-cols-2">
          <input className="input" type="number" value={form.durationMinutes} onChange={(event) => setForm({ ...form, durationMinutes: Number(event.target.value) })} aria-label="Duration minutes" />
          <input className="input" type="number" value={form.passScore} onChange={(event) => setForm({ ...form, passScore: Number(event.target.value) })} aria-label="Pass score" />
        </div>
        <textarea className="input h-40 font-mono text-xs" value={form.questions} onChange={(event) => setForm({ ...form, questions: event.target.value })} aria-label="Questions JSON" />
        <button className="btn btn-primary btn-sm" type="submit">Create template</button>
      </form>
      <form onSubmit={inviteCandidate} className="card grid gap-2 p-4 sm:grid-cols-[1fr_1fr_auto]">
        <input className="input" value={invite.applicationId} onChange={(event) => setInvite({ ...invite, applicationId: event.target.value })} placeholder="Application ID" required />
        <select className="input" value={invite.templateId} onChange={(event) => setInvite({ ...invite, templateId: event.target.value })} aria-label="Template">{templates.map((template) => <option key={template.id} value={template.id}>{template.title}</option>)}</select>
        <button className="btn btn-secondary btn-sm" type="submit">Invite candidate</button>
      </form>
      {message ? <p className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
    </div>
  );
}
