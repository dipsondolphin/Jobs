"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";

const KINDS = [
  { value: "candidate", label: "Job seeker", hint: "Find roles and track applications" },
  { value: "student", label: "Student", hint: "Career passport and graduate roles" },
  { value: "employer", label: "Employer", hint: "Post jobs and manage hiring" },
  { value: "university", label: "University", hint: "Cohorts and employability data" },
];

export function RegisterForm({ defaultKind, next }: { defaultKind: string; next: string }) {
  const router = useRouter();
  const [kind, setKind] = useState(defaultKind);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState("NG");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, fullName, kind, country, locale: "en", acceptedTerms: accepted }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      const destination = next || (kind === "employer" || kind === "university" ? "/employer" : "/dashboard");
      router.push(destination);
      router.refresh();
      return;
    }
    setError(data.detail ?? "Could not create your account.");
    setLoading(false);
  }

  return (
    <form onSubmit={submit} className="mt-5 space-y-4">
      <fieldset>
        <legend className="label">I am joining as</legend>
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map((option) => (
            <button type="button" key={option.value} onClick={() => setKind(option.value)} aria-pressed={kind === option.value}
              className={clsx("rounded-lg border p-3 text-left transition-colors", kind === option.value && "ring-1")}
              style={{ borderColor: kind === option.value ? "var(--brand-primary)" : "var(--border)", background: kind === option.value ? "var(--brand-subtle)" : "var(--surface)" }}>
              <span className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>{option.label}</span>
              <span className="block text-[11px]" style={{ color: "var(--text-muted)" }}>{option.hint}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <label className="label" htmlFor="fullName">Full name</label>
        <input id="fullName" required minLength={2} maxLength={120} className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ada Okafor" autoComplete="name" />
      </div>
      <div>
        <label className="label" htmlFor="reg-email">Email address</label>
        <input id="reg-email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="reg-password">Password</label>
          <input id="reg-password" type="password" required minLength={10} className="input" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 10 characters" autoComplete="new-password" />
        </div>
        <div>
          <label className="label" htmlFor="reg-country">Country</label>
          <select id="reg-country" className="input" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="NG">Nigeria</option><option value="GH">Ghana</option><option value="KE">Kenya</option>
            <option value="ZA">South Africa</option><option value="GB">United Kingdom</option><option value="US">United States</option>
          </select>
        </div>
      </div>
      <label className="flex items-start gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
        <input type="checkbox" required checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5" />
        I agree to the Terms of Service and Privacy Policy, and I understand my profile is not visible publicly unless I choose to publish it.
      </label>
      {error ? <p role="alert" className="text-xs" style={{ color: "var(--color-danger)" }}>{error}</p> : null}
      <button type="submit" className="btn btn-primary w-full" disabled={loading}>{loading ? "Creating account…" : "Create account"}</button>
    </form>
  );
}
