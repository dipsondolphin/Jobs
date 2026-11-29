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
      <p className="text-center text-xs" style={{ color: "var(--text-muted)" }}>
        New to Dexxa Jobs? <Link href="/register" className="link">Create an account</Link>
      </p>
    </form>
  );
}
