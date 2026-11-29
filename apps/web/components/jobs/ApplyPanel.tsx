"use client";

import { useState } from "react";
import Link from "next/link";

export function ApplyPanel({ jobId, applicationMode, externalUrl, signedIn, alreadyApplied }: {
  jobId: string; applicationMode: string; externalUrl?: string | null; signedIn: boolean; alreadyApplied: boolean;
}) {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [coverLetter, setCoverLetter] = useState("");
  const [showForm, setShowForm] = useState(false);

  if (applicationMode === "external" && externalUrl) {
    return (
      <a href={externalUrl} rel="nofollow noopener noreferrer" target="_blank" className="btn btn-primary w-full btn-lg">Apply on employer site</a>
    );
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
    return <div className="rounded-lg px-3 py-2 text-sm" style={{ background: "var(--color-success-bg)", color: "var(--color-success)" }}>Application submitted</div>;
  }

  if (state === "done") {
    return <div className="rounded-lg px-3 py-2 text-sm" style={{ background: "var(--color-success-bg)", color: "var(--color-success)" }}>Application sent. Track it in your dashboard.</div>;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState("loading");
    setMessage("");
    const res = await fetch("/api/actions/applications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId, coverLetter: coverLetter || undefined, answers: [], consent: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setState("done");
    else {
      setState("error");
      setMessage(data.detail ?? data.title ?? "Could not submit your application.");
    }
  }

  if (!showForm) {
    return (
      <div className="space-y-2">
        <button type="button" className="btn btn-primary w-full btn-lg" onClick={() => setShowForm(true)}>Quick apply</button>
        <p className="text-center text-[11px]" style={{ color: "var(--text-muted)" }}>Your profile and primary CV are attached automatically.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label className="label" htmlFor="cover-letter">Cover letter (optional)</label>
        <textarea id="cover-letter" className="input min-h-28" maxLength={8000} value={coverLetter} onChange={(e) => setCoverLetter(e.target.value)}
          placeholder="Tell the employer why you are a strong fit." />
      </div>
      <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
        By applying you consent to Dexxa Jobs OS sharing your profile with this employer under its privacy policy.
      </p>
      {state === "error" ? <p role="alert" className="text-xs" style={{ color: "var(--color-danger)" }}>{message}</p> : null}
      <button type="submit" className="btn btn-primary w-full" disabled={state === "loading"}>
        {state === "loading" ? "Submitting…" : "Submit application"}
      </button>
    </form>
  );
}
