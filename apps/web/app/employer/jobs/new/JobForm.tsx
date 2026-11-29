"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const EMPLOYMENT = ["full_time", "part_time", "contract", "temporary", "internship", "apprenticeship", "freelance", "graduate_programme"];
const LEVELS = ["student", "entry", "junior", "mid", "senior", "lead", "principal", "executive"];

export function JobForm() {
  const router = useRouter();
  const [form, setForm] = useState({
    title: "", summary: "", description: "", employmentType: "full_time", arrangement: "onsite",
    experienceLevel: "mid", city: "Lagos", country: "NG", isRemote: false,
    skills: "", requirements: "", responsibilities: "", salaryMin: "", salaryMax: "",
    currency: "NGN", salaryPeriod: "month", graduateFriendly: false, accessibilityFriendly: false,
  });
  const [error, setError] = useState("");
  const [step, setStep] = useState<"idle" | "creating" | "publishing">("idle");

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setStep("creating");
    const payload = {
      title: form.title,
      description: form.description,
      summary: form.summary || undefined,
      employmentType: form.employmentType,
      arrangement: form.arrangement,
      experienceLevel: form.experienceLevel,
      locations: [{ country: form.country, city: form.city || undefined, isRemote: form.isRemote, remoteScope: form.isRemote ? "worldwide" : undefined }],
      skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean),
      requirements: form.requirements.split("\n").map((s) => s.trim()).filter(Boolean),
      responsibilities: form.responsibilities.split("\n").map((s) => s.trim()).filter(Boolean),
      ...(form.salaryMin ? { salary: { min: Number(form.salaryMin), ...(form.salaryMax ? { max: Number(form.salaryMax) } : {}), currency: form.currency, period: form.salaryPeriod } } : {}),
      isGraduateFriendly: form.graduateFriendly,
      accessibilityFriendly: form.accessibilityFriendly,
      salaryVisible: true,
      benefits: [], screeningQuestions: [], visaSponsorship: false, relocationSupport: false,
      visibility: "public", applicationMode: "quick_apply",
    };

    const created = await fetch("/api/actions/jobs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const createdBody = await created.json().catch(() => ({}));
    if (!created.ok) {
      setError(createdBody.detail ?? createdBody.errors?.[0]?.message ?? "Could not create the job.");
      setStep("idle");
      return;
    }
    setStep("publishing");
    const jobId = createdBody.job.id;
    const published = await fetch("/api/actions/jobs/" + jobId + "/publish", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    if (!published.ok) {
      const body = await published.json().catch(() => ({}));
      setError(body.detail ?? body.errors?.[0]?.message ?? "Job saved as draft but could not be published.");
      setStep("idle");
      return;
    }
    router.push("/employer");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <section className="card p-6">
        <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>Role basics</h2>
        <div className="mt-4 grid gap-4">
          <div>
            <label className="label" htmlFor="title">Job title</label>
            <input id="title" className="input" required minLength={3} maxLength={160} value={form.title} onChange={(e) => update("title", e.target.value)} placeholder="Senior Cybersecurity Architect" />
          </div>
          <div>
            <label className="label" htmlFor="summary">Short summary</label>
            <input id="summary" className="input" maxLength={300} value={form.summary} onChange={(e) => update("summary", e.target.value)} placeholder="One line that appears in search results" />
          </div>
          <div>
            <label className="label" htmlFor="description">Full description</label>
            <textarea id="description" className="input min-h-40" required minLength={40} maxLength={20000} value={form.description} onChange={(e) => update("description", e.target.value)} placeholder="Describe the role, team and impact…" />
          </div>
        </div>
      </section>

      <section className="card p-6">
        <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>Classification and location</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="employmentType">Employment type</label>
            <select id="employmentType" className="input" value={form.employmentType} onChange={(e) => update("employmentType", e.target.value)}>
              {EMPLOYMENT.map((value) => <option key={value} value={value}>{value.replace(/_/g, " ")}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="arrangement">Work arrangement</label>
            <select id="arrangement" className="input" value={form.arrangement} onChange={(e) => update("arrangement", e.target.value)}>
              <option value="onsite">Onsite</option><option value="hybrid">Hybrid</option><option value="remote">Remote</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="experienceLevel">Experience level</label>
            <select id="experienceLevel" className="input" value={form.experienceLevel} onChange={(e) => update("experienceLevel", e.target.value)}>
              {LEVELS.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="city">City</label>
            <input id="city" className="input" value={form.city} onChange={(e) => update("city", e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="country">Country</label>
            <select id="country" className="input" value={form.country} onChange={(e) => update("country", e.target.value)}>
              <option value="NG">Nigeria</option><option value="GH">Ghana</option><option value="KE">Kenya</option>
              <option value="ZA">South Africa</option><option value="GB">United Kingdom</option><option value="US">United States</option>
            </select>
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              <input type="checkbox" checked={form.isRemote} onChange={(e) => update("isRemote", e.target.checked)} /> Remote-eligible
            </label>
          </div>
        </div>
      </section>

      <section className="card p-6">
        <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>Requirements and compensation</h2>
        <div className="mt-4 grid gap-4">
          <div>
            <label className="label" htmlFor="skills">Skills (comma separated)</label>
            <input id="skills" className="input" value={form.skills} onChange={(e) => update("skills", e.target.value)} placeholder="Zero Trust, Cloud Security, Threat Modelling" />
          </div>
          <div>
            <label className="label" htmlFor="requirements">Requirements (one per line)</label>
            <textarea id="requirements" className="input min-h-24" value={form.requirements} onChange={(e) => update("requirements", e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="responsibilities">Responsibilities (one per line)</label>
            <textarea id="responsibilities" className="input min-h-24" value={form.responsibilities} onChange={(e) => update("responsibilities", e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <div><label className="label" htmlFor="salaryMin">Salary min</label><input id="salaryMin" type="number" min={0} className="input" value={form.salaryMin} onChange={(e) => update("salaryMin", e.target.value)} /></div>
            <div><label className="label" htmlFor="salaryMax">Salary max</label><input id="salaryMax" type="number" min={0} className="input" value={form.salaryMax} onChange={(e) => update("salaryMax", e.target.value)} /></div>
            <div><label className="label" htmlFor="currency">Currency</label>
              <select id="currency" className="input" value={form.currency} onChange={(e) => update("currency", e.target.value)}>
                <option value="NGN">NGN</option><option value="USD">USD</option><option value="GBP">GBP</option><option value="EUR">EUR</option><option value="KES">KES</option><option value="ZAR">ZAR</option>
              </select>
            </div>
            <div><label className="label" htmlFor="salaryPeriod">Period</label>
              <select id="salaryPeriod" className="input" value={form.salaryPeriod} onChange={(e) => update("salaryPeriod", e.target.value)}>
                <option value="year">Year</option><option value="month">Month</option><option value="hour">Hour</option>
              </select>
            </div>
          </div>
          <div className="flex flex-wrap gap-5">
            <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              <input type="checkbox" checked={form.graduateFriendly} onChange={(e) => update("graduateFriendly", e.target.checked)} /> Graduate friendly
            </label>
            <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              <input type="checkbox" checked={form.accessibilityFriendly} onChange={(e) => update("accessibilityFriendly", e.target.checked)} /> Accessible workplace
            </label>
          </div>
        </div>
      </section>

      {error ? <p role="alert" className="text-sm" style={{ color: "var(--color-danger)" }}>{error}</p> : null}

      <div className="flex items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={step !== "idle"}>
          {step === "idle" ? "Create and publish" : step === "creating" ? "Creating…" : "Publishing…"}
        </button>
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>Published vacancies are indexed for search within seconds.</p>
      </div>
    </form>
  );
}
