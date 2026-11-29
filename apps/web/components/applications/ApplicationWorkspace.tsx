"use client";

import { useEffect, useState } from "react";

interface Comment { id: string; sender_role: string; body: string; created_at: string }
interface AssessmentItem { id: string; title: string; status: string; due_at?: string }

export function ApplicationWorkspace({ applicationId }: { applicationId: string }) {
  const [tab, setTab] = useState<"messages" | "notes" | "reminders" | "assessments" | "negotiation" | "privacy">("messages");
  const [messages, setMessages] = useState<Comment[]>([]);
  const [notes, setNotes] = useState<Array<{ id: string; body: string; created_at: string }>>([]);
  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);
  const [body, setBody] = useState("");
  const [note, setNote] = useState("");
  const [reminderAt, setReminderAt] = useState("");
  const [negotiation, setNegotiation] = useState({ message: "", proposedSalary: "" });
  const [privacy, setPrivacy] = useState({ hideFromSearch: false, retainDocuments: true, allowFeedback: true });
  const [notice, setNotice] = useState("");

  useEffect(() => {
    (async () => {
      const [m, n, a, p] = await Promise.all([
        fetch("/api/app/" + applicationId + "/messages").then((r) => r.json()).catch(() => ({ messages: [] })),
        fetch("/api/app/" + applicationId + "/notes").then((r) => r.json()).catch(() => ({ notes: [] })),
        fetch("/api/app/" + applicationId + "/assessments").then((r) => r.json()).catch(() => ({ assessments: [] })),
        fetch("/api/app/privacy").then((r) => r.json()).catch(() => ({ privacy: null })),
      ]);
      setMessages(m.messages ?? []); setNotes(n.notes ?? []); setAssessments(a.assessments ?? []);
      if (p.privacy) setPrivacy({ hideFromSearch: p.privacy.hide_from_search, retainDocuments: p.privacy.retain_documents, allowFeedback: p.privacy.allow_feedback });
    })();
  }, [applicationId]);

  async function sendMessage() {
    if (!body.trim()) return;
    const res = await fetch("/api/app/" + applicationId + "/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body }) });
    if (res.ok) { setBody(""); setNotice("Message sent."); const m = await fetch("/api/app/" + applicationId + "/messages").then((r) => r.json()); setMessages(m.messages ?? []); }
  }
  async function addNote() {
    if (!note.trim()) return;
    const res = await fetch("/api/app/" + applicationId + "/notes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: note }) });
    if (res.ok) { setNote(""); setNotice("Note saved."); const n = await fetch("/api/app/" + applicationId + "/notes").then((r) => r.json()); setNotes(n.notes ?? []); }
  }
  async function addReminder() {
    if (!reminderAt) return;
    const res = await fetch("/api/app/" + applicationId + "/reminders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dueAt: new Date(reminderAt).toISOString(), kind: "follow_up" }) });
    if (res.ok) { setNotice("Reminder scheduled."); setReminderAt(""); }
  }
  async function requestNegotiation() {
    if (negotiation.message.trim().length < 5) return;
    const res = await fetch("/api/app/" + applicationId + "/negotiate", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: negotiation.message, proposedSalary: negotiation.proposedSalary ? Number(negotiation.proposedSalary) : undefined, currency: "NGN" }),
    });
    if (res.ok) { setNotice("Negotiation request sent."); setNegotiation({ message: "", proposedSalary: "" }); }
  }
  async function savePrivacy() {
    const res = await fetch("/api/app/privacy", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(privacy) });
    if (res.ok) setNotice("Privacy saved.");
  }

  return (
    <section className="card mt-4 p-5">
      <div className="flex flex-wrap gap-2">
        {(["messages", "notes", "reminders", "assessments", "negotiation", "privacy"] as const).map((item) => (
          <button key={item} type="button" className={"btn btn-sm " + (tab === item ? "btn-primary" : "btn-secondary")} onClick={() => setTab(item)}>{item}</button>
        ))}
      </div>
      {notice ? <p className="mt-2 text-xs" style={{ color: "var(--color-success)" }}>{notice}</p> : null}

      {tab === "messages" ? (
        <div className="mt-4">
          <div className="space-y-2">
            {messages.length === 0 ? <p className="text-sm" style={{ color: "var(--text-muted)" }}>No messages yet.</p> : messages.map((message) => (
              <div key={message.id} className="rounded-lg border p-2 text-sm" style={{ borderColor: "var(--border)" }}>
                <p className="text-[11px] capitalize" style={{ color: "var(--text-muted)" }}>{message.sender_role} · {new Date(message.created_at).toLocaleString("en-GB")}</p>
                <p style={{ color: "var(--text-secondary)" }}>{message.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <input className="input flex-1" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write a message…" />
            <button type="button" className="btn btn-primary btn-sm" onClick={sendMessage}>Send</button>
          </div>
        </div>
      ) : null}

      {tab === "notes" ? (
        <div className="mt-4">
          {notes.map((item) => <p key={item.id} className="mb-2 rounded-lg border p-2 text-sm" style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}>{item.body}</p>)}
          <div className="flex gap-2"><input className="input flex-1" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Private note" /><button type="button" className="btn btn-primary btn-sm" onClick={addNote}>Save</button></div>
        </div>
      ) : null}

      {tab === "reminders" ? (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Follow-up reminder
            <input type="datetime-local" className="input mt-1 block" value={reminderAt} onChange={(event) => setReminderAt(event.target.value)} />
          </label>
          <button type="button" className="btn btn-primary btn-sm" onClick={addReminder}>Schedule</button>
        </div>
      ) : null}

      {tab === "assessments" ? (
        <div className="mt-4 space-y-2">
          {assessments.length === 0 ? <p className="text-sm" style={{ color: "var(--text-muted)" }}>No assessments assigned.</p> : assessments.map((assessment) => (
            <div key={assessment.id} className="flex items-center justify-between rounded-lg border p-2 text-sm" style={{ borderColor: "var(--border)" }}>
              <span style={{ color: "var(--text-secondary)" }}>{assessment.title}</span><span className="badge">{assessment.status}</span>
            </div>
          ))}
        </div>
      ) : null}

      {tab === "negotiation" ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>Request a discussion on base salary. The employer sees your proposal and message.</p>
          <textarea className="input h-24 w-full" placeholder="Why are you requesting a review?" value={negotiation.message} onChange={(event) => setNegotiation({ ...negotiation, message: event.target.value })} />
          <input className="input w-full" type="number" placeholder="Proposed annual/monthly salary" value={negotiation.proposedSalary} onChange={(event) => setNegotiation({ ...negotiation, proposedSalary: event.target.value })} />
          <button type="button" className="btn btn-primary btn-sm" onClick={requestNegotiation}>Send negotiation</button>
        </div>
      ) : null}

      {tab === "privacy" ? (
        <div className="mt-4 space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>
          <label className="flex items-center gap-2"><input type="checkbox" checked={privacy.hideFromSearch} onChange={(event) => setPrivacy({ ...privacy, hideFromSearch: event.target.checked })} /> Hide my profile from recruiter search</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={privacy.retainDocuments} onChange={(event) => setPrivacy({ ...privacy, retainDocuments: event.target.checked })} /> Keep documents after the application closes</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={privacy.allowFeedback} onChange={(event) => setPrivacy({ ...privacy, allowFeedback: event.target.checked })} /> Allow employers to request feedback</label>
          <button type="button" className="btn btn-primary btn-sm" onClick={savePrivacy}>Save privacy</button>
        </div>
      ) : null}
    </section>
  );
}
