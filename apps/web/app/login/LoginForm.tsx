"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [needsMfa, setNeedsMfa] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, ...(totp ? { totp } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      router.push(next.startsWith("/") ? next : "/dashboard");
      router.refresh();
      return;
    }
    if (data.code === "mfa_required" || data.code === "invalid_totp") {
      setNeedsMfa(true);
      setError(data.detail ?? "Enter your authenticator code.");
    } else {
      setError(data.detail ?? "Unable to sign in.");
    }
    setLoading(false);
  }

  async function passkeyLogin() {
    if (!email) { setError("Enter your email address first."); return; }
    setPasskeyLoading(true);
    setError("");
    try {
      const { startAuthentication } = await import("@simplewebauthn/browser");
      const optionsRes = await fetch("/api/passkeys/login/options", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
      const options = await optionsRes.json();
      if (!optionsRes.ok) throw new Error(options.detail ?? "No passkey available for this account.");
      const response = await startAuthentication({ optionsJSON: options });
      const verifyRes = await fetch("/api/passkeys/login/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, response }) });
      if (!verifyRes.ok) { const data = await verifyRes.json().catch(() => ({})); throw new Error(data.detail ?? "Passkey sign-in failed."); }
      router.push(next.startsWith("/") ? next : "/dashboard");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setPasskeyLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 space-y-4">
      <div>
        <label className="label" htmlFor="email">Email address</label>
        <input id="email" type="email" autoComplete="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" required className="input" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••••" />
      </div>
      {needsMfa ? (
        <div>
          <label className="label" htmlFor="totp">Authenticator code</label>
          <input id="totp" inputMode="numeric" pattern="[0-9]{6}" className="input tracking-[0.3em]" value={totp} onChange={(e) => setTotp(e.target.value)} placeholder="000000" />
        </div>
      ) : null}
      {error ? <p role="alert" className="text-xs" style={{ color: "var(--color-danger)" }}>{error}</p> : null}
      <button type="submit" className="btn btn-primary w-full" disabled={loading}>{loading ? "Signing in…" : "Sign in"}</button>
      <button type="button" onClick={passkeyLogin} disabled={passkeyLoading} className="btn btn-secondary w-full">
        {passkeyLoading ? "Waiting for passkey…" : "Sign in with a passkey"}
      </button>
      <p className="text-center text-xs" style={{ color: "var(--text-muted)" }}>
        New to Dexxa Jobs? <Link href="/register" className="link">Create an account</Link>
      </p>
    </form>
  );
}
