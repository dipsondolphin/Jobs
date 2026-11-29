"use client";
import { useState } from "react";
export function AiAssistant({ prompts }: { prompts: any[] }) {
  const [key, setKey] = useState(prompts[0]?.key ?? "");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    const res = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key, input }) });
    const data = await res.json().catch(() => ({}));
    setOutput(res.ok ? data.output : data.detail ?? "Could not run the assistant.");
    setBusy(false);
  }
  return (
    <form onSubmit={run} className="card mt-5 grid gap-2 p-5">
      <select className="input" value={key} onChange={(event) => setKey(event.target.value)} aria-label="Assistant">{prompts.map((prompt) => <option key={prompt.key} value={prompt.key}>{prompt.name}</option>)}</select>
      <textarea className="input h-40" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Describe the role or what you need help with" required />
      <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>{busy ? "Thinking…" : "Run assistant"}</button>
      {output ? <pre className="whitespace-pre-wrap rounded-lg p-3 text-sm" style={{ background: "var(--surface-secondary)", color: "var(--text-secondary)" }}>{output}</pre> : null}
    </form>
  );
}
