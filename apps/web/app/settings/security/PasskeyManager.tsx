"use client";

import { useEffect, useState } from "react";

interface Passkey { id: string; device_type?: string; backed_up?: boolean; created_at: string; last_used_at?: string }

export function PasskeyManager() {
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [state, setState] = useState<"idle" | "busy">("idle");
  const [message, setMessage] = useState("");

  async function load() {
    const data = await fetch("/api/passkeys").then((res) => res.json()).catch(() => ({ passkeys: [] }));
    setPasskeys(data.passkeys ?? []);
  }
  useEffect(() => { void load(); }, []);

  async function register() {
    setState("busy"); setMessage("");
    try {
      const { startRegistration } = await import("@simplewebauthn/browser");
      const optionsRes = await fetch("/api/passkeys/register/options", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const options = await optionsRes.json();
      if (!optionsRes.ok) throw new Error(options.detail ?? "Unable to start registration");
      const response = await startRegistration({ optionsJSON: options });
      const verifyRes = await fetch("/api/passkeys/register/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ response }) });
      const data = await verifyRes.json().catch(() => ({}));
      if (!verifyRes.ok) throw new Error(data.detail ?? "Registration failed");
      setMessage("Passkey registered.");
      await load();
    } catch (error) {
      setMessage((error as Error).message);
    } finally { setState("idle"); }
  }

  async function remove(id: string) {
    setState("busy");
    await fetch("/api/passkeys/remove", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    await load();
    setState("idle");
  }

  return (
    <section className="card mt-5 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Passkeys</h2>
        <button type="button" className="btn btn-primary btn-sm" onClick={register} disabled={state === "busy"}>Add a passkey</button>
      </div>
      {message ? <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
      <ul className="mt-4 space-y-2">
        {passkeys.map((passkey) => (
          <li key={passkey.id} className="flex items-center justify-between rounded-lg border p-3 text-sm" style={{ borderColor: "var(--border)" }}>
            <div>
              <p style={{ color: "var(--text-primary)" }}>{passkey.device_type ?? "Passkey"}{passkey.backed_up ? " · synced" : ""}</p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>Added {new Date(passkey.created_at).toLocaleDateString("en-GB")}</p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => remove(passkey.id)} disabled={state === "busy"}>Remove</button>
          </li>
        ))}
        {passkeys.length === 0 ? <li className="text-sm" style={{ color: "var(--text-muted)" }}>No passkeys yet.</li> : null}
      </ul>
    </section>
  );
}
