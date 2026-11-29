"use client";

import { useState } from "react";

export function SalarySubmitForm({ country }: { country: string }) {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState("loading");
    const form = new FormData(event.currentTarget);
    const res = await fetch("/api/actions/salaries/submissions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jobTitle: form.get("jobTitle"),
        country: form.get("country"),
        currency: form.get("currency"),
        amount: Number(form.get("amount")),
        period: form.get("period"),
        experienceLevel: form.get("experienceLevel") || undefined,
        anonymous: true,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) { setState("done"); setMessage("Thank you. Your submission is included in future benchmarks."); }
    else { setState("error"); setMessage(data.detail ?? "Could not submit. Sign in and try again."); }
  }

  if (state === "done") {
    return <aside className="card p-5"><p className="text-sm" style={{ color: "var(--color-success)" }}>{message}</p></aside>;
  }

  return (
    <aside className="card p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Contribute anonymously</h2>
      <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Your identity is never attached to a published statistic.</p>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <div><label className="label" htmlFor="jobTitle">Job title</label><input id="jobTitle" name="jobTitle" required minLength={2} maxLength={120} className="input" placeholder="Product Manager" /></div>
        <div className="grid grid-cols-2 gap-2">
          <div><label className="label" htmlFor="amount">Amount</label><input id="amount" name="amount" type="number" min={1} required className="input" /></div>
          <div><label className="label" htmlFor="currency">Currency</label>
            <select id="currency" name="currency" className="input" defaultValue={country === "NG" ? "NGN" : "USD"}>
              <option value="NGN">NGN</option><option value="USD">USD</option><option value="GBP">GBP</option><option value="EUR">EUR</option><option value="KES">KES</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div><label className="label" htmlFor="period">Period</label>
            <select id="period" name="period" className="input" defaultValue="month"><option value="month">Month</option><option value="year">Year</option><option value="hour">Hour</option></select>
          </div>
          <div><label className="label" htmlFor="experienceLevel">Level</label>
            <select id="experienceLevel" name="experienceLevel" className="input" defaultValue="mid">
              <option value="">Any</option><option value="entry">Entry</option><option value="junior">Junior</option><option value="mid">Mid</option><option value="senior">Senior</option><option value="lead">Lead</option>
            </select>
          </div>
        </div>
        <input type="hidden" name="country" value={country} />
        {state === "error" ? <p role="alert" className="text-xs" style={{ color: "var(--color-danger)" }}>{message}</p> : null}
        <button type="submit" className="btn btn-primary w-full" disabled={state === "loading"}>{state === "loading" ? "Submitting…" : "Submit salary"}</button>
      </form>
    </aside>
  );
}
