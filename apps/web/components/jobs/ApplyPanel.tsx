"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Question { id: string; question?: string; label?: string; type?: string }
interface DocumentItem { id: string; kind?: string; filename?: string }

export function ApplyPanel({ jobId, applicationMode, externalUrl, signedIn, alreadyApplied, screeningQuestions = [] }: {
  jobId: string; applicationMode: string; externalUrl?: string | null; signedIn: boolean; alreadyApplied: boolean; screeningQuestions?: Question[];
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [coverLetter, setCoverLetter] = useState("");
  const [resumeDocumentId, setResumeDocumentId] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [state, setState] = useState<"idle" | "saving" | "submitting" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  const steps = ["Review", "CV", "Questions", "Consent"];
  const total = steps.length;

  useEffect(() => {
    if (!open) return;
    (async () => {
      const draft = await fetch("/api/applications/draft/" + jobId).then((res) => res.json()).catch(() => null);
      const payload = draft?.draft?.payload ?? {};
      if (payload.coverLetter) setCoverLetter(payload.coverLetter);
      if (payload.resumeDocumentId) setResumeDocumentId(payload.resumeDocumentId);
      if (payload.answers) setAnswers(Object.fromEntries((payload.answers as any[]).map((item) => [item.questionId, String(item.value)])));
      if (draft?.draft?.step) setStep(Math.min(Number(draft.draft.step), total));
      const docs = await fetch("/api/candidates/documents").then((res) => res.json()).catch(() => ({ documents: [] }));
      setDocuments(docs.documents ?? []);
    })();
  }, [open, jobId, total]);

  async function save(nextStep: number) {
    setStep(nextStep);
    setState("saving");
    await fetch("/api/applications/draft/" + jobId, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ step: nextStep, payload: { coverLetter, resumeDocumentId, answers: Object.entries(answers).map(([questionId, value]) => ({ questionId, value })) } }),
    }).catch(() => undefined);
    setState("idle");
  }

  async function submit() {
    setState("submitting");
    setMessage("");
    const res = await fetch("/api/applications/submit", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId, coverLetter, resumeDocumentId: resumeDocumentId || undefined, answers: Object.entries(answers).map(([questionId, value]) => ({ questionId, value })) }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) { setState("done"); setMessage("Application submitted."); }
    else { setState("error"); setMessage(data.detail ?? "Could not submit the application."); }
  }

  if (applicationMode === "external" && externalUrl) {
    return <a href={externalUrl} rel="nofollow noopener noreferrer" target="_blank" className="btn btn-primary w-full btn-lg">Apply on employer site</a>;
  }
  if (!signedIn) {
    return (
      <div className="space-y-2">
        <Link href={"/login?next=/jobs/" + jobId} className="btn btn-primary w-full btn-lg">Sign in to apply</Link>
        <Link href={"/register?kind=candidate&next=/jobs/" + jobId} className="btn btn-secondary w-full">Create a free account</Link>
      </div>
    );
  }
  if (alreadyApplied) {
    return <div className="rounded-lg px-3 py-2 text-sm" style={{ background: "var(--color-success-bg)", color: "var(--color-success)" }}>Application submitted — track it in <Link className="link" href="/applications">My applications</Link>.</div>;
  }
  if (!open) {
    return <button type="button" className="btn btn-primary w-full btn-lg" onClick={() => setOpen(true)}>Apply for this job</button>;
  }

  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>Step {step} of {total}: {steps[step - 1]}</p>
        <button type="button" className="text-xs link" onClick={() => setOpen(false)}>Close</button>
      </div>

      {step === 1 ? (
        <div className="mt-3">
          <label className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>Cover letter (optional)</label>
          <textarea className="input mt-1 h-32 w-full" value={coverLetter} onChange={(event) => setCoverLetter(event.target.value)} placeholder="Why are you a strong fit for this role?" />
        </div>
      ) : null}

      {step === 2 ? (
        <div className="mt-3">
          <label className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>Choose a CV</label>
          <select className="input mt-1 w-full" value={resumeDocumentId} onChange={(event) => setResumeDocumentId(event.target.value)}>
            <option value="">No CV attached</option>
            {documents.map((document) => <option key={document.id} value={document.id}>{document.filename ?? document.kind ?? document.id}</option>)}
          </select>
          <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>Manage documents in your <Link className="link" href="/cv">document studio</Link>.</p>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="mt-3 space-y-3">
          {screeningQuestions.length === 0 ? <p className="text-sm" style={{ color: "var(--text-muted)" }}>No screening questions for this role.</p> : screeningQuestions.map((question) => (
            <div key={question.id}>
              <label className="text-sm" style={{ color: "var(--text-primary)" }}>{question.question ?? question.label ?? question.id}</label>
              <input className="input mt-1 w-full" value={answers[question.id] ?? ""} onChange={(event) => setAnswers({ ...answers, [question.id]: event.target.value })} />
            </div>
          ))}
        </div>
      ) : null}

      {step === 4 ? (
        <div className="mt-3 space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>
          <p>By submitting you confirm the information is accurate and consent to the employer processing your application.</p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>Your draft is saved automatically. You can amend before a decision.</p>
          {message ? <p className="text-xs" style={{ color: state === "error" ? "var(--color-danger)" : "var(--color-success)" }}>{message}</p> : null}
        </div>
      ) : null}

      <div className="mt-4 flex justify-between">
        <button type="button" className="btn btn-secondary btn-sm" disabled={step === 1} onClick={() => save(step - 1)}>Back</button>
        {step < total
          ? <button type="button" className="btn btn-primary btn-sm" onClick={() => save(step + 1)}>{state === "saving" ? "Saving…" : "Continue"}</button>
          : <button type="button" className="btn btn-primary btn-sm" onClick={submit} disabled={state === "submitting" || state === "done"}>{state === "submitting" ? "Submitting…" : state === "done" ? "Submitted" : "Submit application"}</button>}
      </div>
    </div>
  );
}
