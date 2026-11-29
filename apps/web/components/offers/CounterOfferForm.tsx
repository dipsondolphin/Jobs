"use client";
import { useState } from "react";
export function CounterOfferForm({ offerId }: { offerId: string }) {
  const [salary, setSalary] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/offers/counter", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ offerId, salary: salary ? Number(salary) : undefined, note }) });
    setMessage(res.ok ? "Counteroffer sent." : "Could not send counteroffer.");
  }
  return (
    <form onSubmit={submit} className="mt-2 flex flex-wrap gap-2">
      <input className="input w-36" type="number" value={salary} onChange={(event) => setSalary(event.target.value)} placeholder="Target salary" aria-label="Target salary" />
      <input className="input flex-1" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Note" aria-label="Counteroffer note" />
      <button className="btn btn-secondary btn-sm" type="submit">Counter</button>
      {message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </form>
  );
}
