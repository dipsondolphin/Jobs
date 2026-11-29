"use client";
import { useState } from "react";
const COUNTRIES = [["NG","Nigeria"],["GH","Ghana"],["KE","Kenya"],["ZA","South Africa"],["GB","United Kingdom"],["US","United States"]];
const CURRENCIES = ["NGN","USD","GBP","GHS","KES","ZAR"];
export function PreferenceForm({ country, currency }: { country: string; currency: string }) {
  const [form, setForm] = useState({ country, currency });
  const [message, setMessage] = useState("");
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/preferences", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
    setMessage(res.ok ? "Preferences saved." : "Could not save.");
  }
  return (
    <form onSubmit={save} className="card mt-5 grid gap-2 p-5">
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Country<select className="input mt-1" value={form.country} onChange={(event) => setForm({ ...form, country: event.target.value })}>{COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Currency<select className="input mt-1" value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value })}>{CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}</select></label>
      <div><button className="btn btn-primary btn-sm" type="submit">Save preferences</button>{message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>
    </form>
  );
}
