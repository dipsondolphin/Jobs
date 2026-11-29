"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const LEVELS = ["basic", "conversational", "professional", "fluent", "native"];

export function ProfileEditor({ initial }: { initial: any }) {
  const router = useRouter();
  const profile = initial.profile ?? {};
  const [form, setForm] = useState({
    fullName: profile.full_name ?? "",
    headline: profile.headline ?? "",
    summary: profile.summary ?? "",
    phone: profile.phone ?? "",
    country: profile.country ?? "NG",
    city: profile.city ?? "",
    salaryMin: profile.salary_min ?? "",
    salaryMax: profile.salary_max ?? "",
    currency: profile.currency ?? "NGN",
    salaryPeriod: profile.salary_period ?? "month",
    noticePeriodDays: profile.notice_period_days ?? "",
    visibility: profile.visibility ?? "recruiters",
    openToWork: profile.open_to_work ?? true,
    githubUrl: profile.github_url ?? "",
    linkedinUrl: profile.linkedin_url ?? "",
    websiteUrl: profile.website_url ?? "",
    workAuthorisation: profile.work_authorisation ?? "",
    relocationPreference: profile.relocation_preference ?? "maybe",
    preferredIndustries: (profile.preferred_industries ?? []).join(", "),
    preferredLocations: (profile.preferred_locations ?? []).join(", "),
    languages: (profile.languages ?? []).map((l: any) => l.name + ":" + l.level).join(", "),
    confidentialMode: profile.confidential_mode ?? false,
    indexingAllowed: profile.indexing_allowed ?? false,
  });
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [certifications, setCertifications] = useState<any[]>(initial.certifications ?? []);
  const [projects, setProjects] = useState<any[]>(initial.projects ?? []);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setStatus("");
    const languages = String(form.languages).split(",").map((entry: string) => entry.trim()).filter(Boolean).map((entry: string) => {
      const [name, level] = entry.split(":").map((value) => value.trim());
      return { name, level: LEVELS.includes(level) ? level : "professional" };
    });
    const payload = {
      ...form,
      salaryMin: form.salaryMin === "" ? undefined : Number(form.salaryMin),
      salaryMax: form.salaryMax === "" ? undefined : Number(form.salaryMax),
      noticePeriodDays: form.noticePeriodDays === "" ? undefined : Number(form.noticePeriodDays),
      preferredIndustries: String(form.preferredIndustries).split(",").map((s: string) => s.trim()).filter(Boolean),
      preferredLocations: String(form.preferredLocations).split(",").map((s: string) => s.trim()).filter(Boolean),
      languages,
      githubUrl: form.githubUrl || undefined,
      linkedinUrl: form.linkedinUrl || undefined,
      websiteUrl: form.websiteUrl || undefined,
    };
    const res = await fetch("/api/actions/candidates/me", {
      method: "POST",
      headers: { "content-type": "application/json", "x-dexxa-method": "PUT" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (res.ok) { setStatus("Profile saved."); router.refresh(); }
    else setStatus(data.detail ?? data.errors?.[0]?.message ?? "Could not save the profile.");
  }

  async function addCertification(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const res = await fetch("/api/actions/candidates/me/certifications", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: formData.get("name"), issuer: formData.get("issuer") || undefined, issuedYear: formData.get("year") ? Number(formData.get("year")) : undefined }),
    });
    if (res.ok) { const created = await res.json(); setCertifications([...certifications, { id: created.id, name: formData.get("name"), issuer: formData.get("issuer"), issued_year: formData.get("year") }]); (event.target as HTMLFormElement).reset(); }
  }

  async function addProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const technologies = String(formData.get("technologies") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const res = await fetch("/api/actions/candidates/me/projects", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: formData.get("name"), description: formData.get("description") || undefined, technologies }),
    });
    if (res.ok) { const created = await res.json(); setProjects([...projects, { id: created.id, name: formData.get("name"), description: formData.get("description"), technologies }]); (event.target as HTMLFormElement).reset(); }
  }

  const field = (label: string, key: keyof typeof form, type = "text", placeholder = "") => (
    <div>
      <label className="label" htmlFor={String(key)}>{label}</label>
      <input id={String(key)} type={type} className="input" value={String(form[key] ?? "")} placeholder={placeholder} onChange={(e) => set(key, e.target.value as any)} />
    </div>
  );

  return (
    <form onSubmit={save} className="space-y-6">
      <section className="card p-6">
        <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>Identity</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {field("Full name", "fullName")}
          {field("Professional headline", "headline", "text", "Senior Backend Engineer")}
          <div>
            <label className="label" htmlFor="visibility">Profile visibility</label>
            <select id="visibility" className="input" value={form.visibility} onChange={(e) => set("visibility", e.target.value)}>
              <option value="public">Public — indexable and shareable</option>
              <option value="recruiters">Recruiters only (default)</option>
              <option value="private">Private</option>
            </select>
          </div>
          <div className="flex items-end gap-4">
            <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              <input type="checkbox" checked={form.openToWork} onChange={(e) => set("openToWork", e.target.checked)} /> Open to work
            </label>
            <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              <input type="checkbox" checked={form.confidentialMode} onChange={(e) => set("confidentialMode", e.target.checked)} /> Confidential
            </label>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="summary">Professional summary</label>
            <textarea id="summary" className="input min-h-28" maxLength={4000} value={form.summary} onChange={(e) => set("summary", e.target.value)} />
          </div>
        </div>
      </section>

      <section className="card p-6">
        <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>Contact and location</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {field("Phone", "phone")}
          {field("City", "city", "text", "Lagos")}
          <div>
            <label className="label" htmlFor="country">Country</label>
            <select id="country" className="input" value={form.country} onChange={(e) => set("country", e.target.value)}>
              <option value="NG">Nigeria</option><option value="GH">Ghana</option><option value="KE">Kenya</option>
              <option value="ZA">South Africa</option><option value="GB">United Kingdom</option><option value="US">United States</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="workAuthorisation">Work authorisation</label>
            <input id="workAuthorisation" className="input" value={form.workAuthorisation} onChange={(e) => set("workAuthorisation", e.target.value)} placeholder="Citizen, permanent resident, requires sponsorship…" />
          </div>
          {field("GitHub", "githubUrl", "url", "https://github.com/you")}
          {field("LinkedIn", "linkedinUrl", "url", "https://linkedin.com/in/you")}
          {field("Website", "websiteUrl", "url", "https://you.dev")}
          <div>
            <label className="label" htmlFor="relocation">Relocation</label>
            <select id="relocation" className="input" value={form.relocationPreference} onChange={(e) => set("relocationPreference", e.target.value)}>
              <option value="yes">Willing to relocate</option><option value="maybe">Open to discussion</option><option value="no">Not willing to relocate</option>
            </select>
          </div>
        </div>
      </section>

      <section className="card p-6">
        <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>Preferences</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {field("Preferred industries (comma separated)", "preferredIndustries")}
          {field("Preferred locations (comma separated)", "preferredLocations")}
          {field("Languages (Language:level, comma separated)", "languages", "text", "English:native, Yoruba:fluent")}
          <div className="grid grid-cols-3 gap-2">
            <div><label className="label" htmlFor="salaryMin">Salary min</label><input id="salaryMin" type="number" className="input" value={form.salaryMin as any} onChange={(e) => set("salaryMin", e.target.value as any)} /></div>
            <div><label className="label" htmlFor="salaryMax">Salary max</label><input id="salaryMax" type="number" className="input" value={form.salaryMax as any} onChange={(e) => set("salaryMax", e.target.value as any)} /></div>
            <div><label className="label" htmlFor="currency">Currency</label>
              <select id="currency" className="input" value={form.currency} onChange={(e) => set("currency", e.target.value)}>
                <option value="NGN">NGN</option><option value="USD">USD</option><option value="GBP">GBP</option><option value="EUR">EUR</option>
              </select>
            </div>
          </div>
          {field("Notice period (days)", "noticePeriodDays", "number")}
        </div>
      </section>

      <div className="flex items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : "Save profile"}</button>
        <p className="text-xs" style={{ color: status.startsWith("Profile saved") ? "var(--color-success)" : "var(--color-danger)" }} role="status">{status}</p>
      </div>

      <section className="card p-6">
        <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>Certifications</h2>
        <ul className="mt-3 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>
          {certifications.map((item) => <li key={item.id}>{item.name}{item.issuer ? " — " + item.issuer : ""}{item.issued_year ? " (" + item.issued_year + ")" : ""}</li>)}
          {certifications.length === 0 ? <li style={{ color: "var(--text-muted)" }}>No certifications yet.</li> : null}
        </ul>
        <form onSubmit={addCertification} className="mt-3 grid gap-2 sm:grid-cols-[2fr_1fr_80px_auto]">
          <input name="name" required className="input" placeholder="Certification name" aria-label="Certification name" />
          <input name="issuer" className="input" placeholder="Issuer" aria-label="Issuer" />
          <input name="year" type="number" className="input" placeholder="Year" aria-label="Year" />
          <button className="btn btn-secondary">Add</button>
        </form>
      </section>

      <section className="card p-6">
        <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>Projects</h2>
        <ul className="mt-3 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>
          {projects.map((item) => <li key={item.id}>{item.name}{item.technologies?.length ? " [" + item.technologies.join(", ") + "]" : ""}{item.description ? " — " + item.description : ""}</li>)}
          {projects.length === 0 ? <li style={{ color: "var(--text-muted)" }}>No projects yet.</li> : null}
        </ul>
        <form onSubmit={addProject} className="mt-3 grid gap-2 sm:grid-cols-4">
          <input name="name" required className="input" placeholder="Project name" aria-label="Project name" />
          <input name="technologies" className="input" placeholder="TypeScript, PostgreSQL" aria-label="Technologies" />
          <input name="description" className="input" placeholder="Short description" aria-label="Description" />
          <button className="btn btn-secondary">Add</button>
        </form>
      </section>
    </form>
  );
}
