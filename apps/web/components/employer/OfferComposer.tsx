"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function OfferComposer() {
  const router = useRouter();
  const [form, setForm] = useState({ applicationId: "", salary: 0, currency: "NGN", period: "month", startDate: "", bonus: 0, equity: "", allowances: "" });
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const payload: any = { applicationId: form.applicationId, salary: form.salary || undefined, currency: form.currency, period: form.period, bonus: form.bonus || undefined, equity: form.equity || undefined, allowances: form.allowances ? form.allowances.split(",").map((item) => item.trim()) : undefined };
    if (form.startDate) payload.startDate = form.startDate;
    const res = await fetch("/api/employer-offers/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? "Offer created." : data.detail ?? "Could not create offer.");
    if (res.ok) router.refresh();
  }
  return (
    <form onSubmit={submit} className="card mt-5 grid gap-2 p-4">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Create offer</h2>
      <input className="input" value={form.applicationId} onChange={(event) => setForm({ ...form, applicationId: event.target.value })} placeholder="Application ID" aria-label="Application ID" required />
      <div className="grid gap-2 sm:grid-cols-3">
        <input className="input" type="number" value={form.salary} onChange={(event) => setForm({ ...form, salary: Number(event.target.value) })} placeholder="Base salary" aria-label="Base salary" />
        <select className="input" value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value })} aria-label="Currency"><option>NGN</option><option>USD</option><option>GBP</option></select>
        <select className="input" value={form.period} onChange={(event) => setForm({ ...form, period: event.target.value })} aria-label="Period"><option value="month">Monthly</option><option value="year">Annual</option><option value="hour">Hourly</option></select>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <input className="input" type="number" value={form.bonus} onChange={(event) => setForm({ ...form, bonus: Number(event.target.value) })} placeholder="Bonus" aria-label="Bonus" />
        <input className="input" value={form.equity} onChange={(event) => setForm({ ...form, equity: event.target.value })} placeholder="Equity (e.g. 0.1%)" aria-label="Equity" />
        <input className="input" type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} aria-label="Start date" />
      </div>
      <input className="input" value={form.allowances} onChange={(event) => setForm({ ...form, allowances: event.target.value })} placeholder="Allowances, comma separated" aria-label="Allowances" />
      <div><button className="btn btn-primary btn-sm" type="submit">Create offer</button>{message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>
    </form>
  );
}
