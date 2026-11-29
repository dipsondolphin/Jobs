"use client";
import { useEffect, useState } from "react";

interface Client { id: string; name: string; client_id: string; scopes: string[]; revoked_at?: string }

export function OAuthClientManager() {
  const [clients, setClients] = useState<Client[]>([]);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState("jobs.read");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const data = await fetch("/api/developer/oauth-clients").then((res) => res.json()).catch(() => ({ clients: [] }));
    setClients(data.clients ?? []);
  }
  useEffect(() => { void load(); }, []);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const res = await fetch("/api/developer/oauth-clients", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, scopes: scopes.split(",").map((scope) => scope.trim()).filter(Boolean) }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) { setSecret(data.clientSecret); setName(""); await load(); }
    else setError(data.detail ?? "Could not create client");
  }

  async function revoke(id: string) {
    await fetch("/api/developer/oauth-clients?id=" + id, { method: "DELETE" });
    await load();
  }

  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Service accounts (OAuth clients)</h2>
      <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Client-credentials grant with scoped permissions.</p>
      <form onSubmit={create} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Client name" required />
        <input className="input" value={scopes} onChange={(event) => setScopes(event.target.value)} placeholder="scopes (comma separated)" />
        <button className="btn btn-primary btn-sm" type="submit">Create</button>
      </form>
      {error ? <p className="mt-2 text-xs" style={{ color: "var(--color-danger)" }}>{error}</p> : null}
      {secret ? <p className="mt-2 break-all text-xs" style={{ color: "var(--color-warning)" }}>Client secret (shown once): {secret}</p> : null}
      <ul className="mt-4 space-y-2">
        {clients.map((client) => (
          <li key={client.id} className="flex items-center justify-between rounded-lg border p-2 text-sm" style={{ borderColor: "var(--border)" }}>
            <span style={{ color: "var(--text-secondary)" }}>{client.name} · <code>{client.client_id}</code> · {client.scopes.join(", ")}</span>
            {client.revoked_at ? <span className="badge">revoked</span> : <button className="btn btn-secondary btn-sm" type="button" onClick={() => revoke(client.id)}>Revoke</button>}
          </li>
        ))}
        {clients.length === 0 ? <li className="text-sm" style={{ color: "var(--text-muted)" }}>No OAuth clients.</li> : null}
      </ul>
    </section>
  );
}
