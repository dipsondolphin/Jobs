"use client";
import { useState } from "react";

export function ApiPlayground({ endpoints }: { endpoints: string[] }) {
  const gateway = process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://127.0.0.1:4000";
  const [method, setMethod] = useState("GET");
  const [path, setPath] = useState(endpoints[0] ?? "/api/v1/jobs");
  const [token, setToken] = useState("");
  const [body, setBody] = useState("");
  const [result, setResult] = useState("");
  const [status, setStatus] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true); setResult("");
    try {
      const res = await fetch(gateway + path, {
        method,
        headers: { ...(token ? { authorization: "Bearer " + token } : {}), ...(method !== "GET" ? { "content-type": "application/json" } : {}) },
        body: method === "GET" || method === "HEAD" ? undefined : body,
      });
      setStatus(res.status);
      setResult((await res.text()).slice(0, 4000));
    } catch (error) {
      setStatus(null); setResult((error as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>API playground</h2>
      <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Paste an access token from the token exchange. Requests go directly to the gateway.</p>
      <div className="mt-3 grid gap-2">
        <div className="flex gap-2">
          <select className="input w-24" value={method} onChange={(event) => setMethod(event.target.value)} aria-label="HTTP method">
            {["GET", "POST", "PUT", "PATCH", "DELETE"].map((value) => <option key={value}>{value}</option>)}
          </select>
          <input className="input flex-1" value={path} onChange={(event) => setPath(event.target.value)} aria-label="Request path" list="api-paths" />
          <datalist id="api-paths">{endpoints.map((endpoint) => <option key={endpoint} value={endpoint} />)}</datalist>
        </div>
        <input className="input" value={token} onChange={(event) => setToken(event.target.value)} placeholder="Bearer access token (optional for public endpoints)" aria-label="Access token" />
        {method !== "GET" ? <textarea className="input h-24" value={body} onChange={(event) => setBody(event.target.value)} placeholder='{"key":"value"}' aria-label="Request body" /> : null}
        <div className="flex items-center gap-3"><button className="btn btn-primary btn-sm" type="button" onClick={send} disabled={busy}>{busy ? "Sending…" : "Send request"}</button>{status !== null ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>Status {status}</span> : null}</div>
        {result ? <pre className="max-h-80 overflow-auto rounded-lg p-3 text-xs" style={{ background: "var(--surface-secondary)", color: "var(--text-secondary)" }}>{result}</pre> : null}
      </div>
    </section>
  );
}
