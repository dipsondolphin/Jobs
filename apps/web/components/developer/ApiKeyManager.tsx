"use client";
import { useEffect, useState } from "react";

interface Key { id: string; name: string; prefix: string; scopes: string[]; expires_at: string; revoked_at?: string }

export function ApiKeyManager() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const data = await fetch("/api/developer/keys").then((res) => res.json()).catch(() => ({ keys: [] }));
    setKeys(data.keys ?? []);
  }
  useEffect(() => { void load(); }, []);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const res = await fetch("/api/developer/keys", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, scopes: ["jobs.read"] }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) { setCreated(data.key); setName(""); await load(); }
    else setError(data.detail ?? "Could not create key");
  }

  async function revoke(id: string) {
    await fetch("/api/developer/keys?id=" + id, { method: "DELETE" });
    await load();
  }

  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>API keys</h2>
      <form onSubmit={create} className="mt-3 flex gap-2">
        <input className="input flex-1" value={name} onChange={(event) => setName(event.target.value)} placeholder="Key name (e.g. CI pipeline)" required />
        <button className="btn btn-primary btn-sm" type="submit">Create key</button>
      </form>
      {error ? <p className="mt-2 text-xs" style={{ color: "var(--color-danger)" }}>{error}</p> : null}
      {created ? (
        <div className="mt-3 rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
          <p className="text-xs" style={{ color: "var(--color-warning)" }}>Copy this key now — it will not be shown again.</p>
          <code className="mt-1 block break-all text-xs" style={{ color: "var(--text-primary)" }}>{created}</code>
        </div>
      ) : null}
      <ul className="mt-4 space-y-2">
        {keys.map((key) => (
          <li key={key.id} className="flex items-center justify-between rounded-lg border p-2 text-sm" style={{ borderColor: "var(--border)" }}>
            <span style={{ color: "var(--text-secondary)" }}>{key.name} · <code>{key.prefix}…</code> · expires {new Date(key.expires_at).toLocaleDateString("en-GB")}</span>
            {key.revoked_at ? <span className="badge">revoked</span> : <button className="btn btn-secondary btn-sm" type="button" onClick={() => revoke(key.id)}>Revoke</button>}
          </li>
        ))}
        {keys.length === 0 ? <li className="text-sm" style={{ color: "var(--text-muted)" }}>No keys yet.</li> : null}
      </ul>
      <div className="mt-4 rounded-lg p-3 text-xs" style={{ background: "var(--surface-secondary)", color: "var(--text-muted)" }}>
        <p className="font-semibold" style={{ color: "var(--text-primary)" }}>Exchange a key for a token</p>
        <code className="mt-1 block break-all">POST /api/v1/auth/api-key/token&#123;"apiKey":"dxk_..."&#125;</code>
      </div>
    </section>
  );
}
