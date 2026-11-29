"use client";

import { useState } from "react";

export function SalaryTools() {
  const [annual, setAnnual] = useState(12_000_000);
  const [tax, setTax] = useState<any>(null);
  const [amount, setAmount] = useState(1_000_000);
  const [from, setFrom] = useState("NGN");
  const [to, setTo] = useState("USD");
  const [conversion, setConversion] = useState<any>(null);
  const [error, setError] = useState("");

  async function calculateTax() {
    setError("");
    const res = await fetch("/api/v1/salaries/tax?annual=" + annual + "&country=NG");
    const data = await res.json();
    if (res.ok) setTax(data); else setError(data.detail ?? "Could not calculate");
  }

  async function convert() {
    setError("");
    const res = await fetch("/api/v1/salaries/convert?amount=" + amount + "&from=" + from + "&to=" + to);
    const data = await res.json();
    if (res.ok) setConversion(data); else setError(data.detail ?? "Could not convert");
  }

  const money = (value: number, currency = "NGN") => new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Gross-to-net (Nigeria PAYE)</h2>
        <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Rule version NG-PAYE-2024 · 8% pension · indicative only</p>
        <div className="mt-3 flex gap-2">
          <input type="number" min={0} className="input h-9" value={annual} onChange={(e) => setAnnual(Number(e.target.value))} aria-label="Annual gross" />
          <button type="button" className="btn btn-secondary btn-sm" onClick={calculateTax}>Calculate</button>
        </div>
        {tax ? (
          <dl className="mt-3 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>
            <div className="flex justify-between"><dt>Tax</dt><dd>{money(tax.tax)}</dd></div>
            <div className="flex justify-between"><dt>Pension</dt><dd>{money(tax.pension)}</dd></div>
            <div className="flex justify-between font-semibold" style={{ color: "var(--text-primary)" }}><dt>Net annual</dt><dd>{money(tax.net)}</dd></div>
            <div className="flex justify-between"><dt>Net monthly</dt><dd>{money(tax.monthlyNet)}</dd></div>
          </dl>
        ) : null}
      </section>
      <section className="card p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Currency conversion</h2>
        <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Static reference table — not a live FX feed.</p>
        <div className="mt-3 grid grid-cols-[1fr_80px_80px_auto] gap-2">
          <input type="number" min={1} className="input h-9" value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-label="Amount" />
          <select className="input h-9" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From currency"><option>NGN</option><option>USD</option><option>GBP</option><option>KES</option></select>
          <select className="input h-9" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To currency"><option>USD</option><option>NGN</option><option>GBP</option><option>KES</option></select>
          <button type="button" className="btn btn-secondary btn-sm" onClick={convert}>Convert</button>
        </div>
        {conversion ? <p className="mt-3 text-sm" style={{ color: "var(--text-primary)" }}>{money(conversion.amount, conversion.from)} ≈ <strong>{money(conversion.converted, conversion.to)}</strong></p> : null}
      </section>
      {error ? <p className="text-xs md:col-span-2" style={{ color: "var(--color-danger)" }} role="alert">{error}</p> : null}
    </div>
  );
}
