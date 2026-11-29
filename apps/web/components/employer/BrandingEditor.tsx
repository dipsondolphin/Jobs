"use client";
import { useState } from "react";
export function BrandingEditor({ org }: { org: any }) {
  const [form, setForm] = useState({
    coverImageUrl: org.cover_image_url ?? "",
    history: org.history ?? "",
    diversity: org.diversity ?? "",
    accessibility: org.accessibility ?? "",
    sustainability: org.sustainability ?? "",
    salaryInfo: org.salary_info ?? "",
    interviewInsights: org.interview_insights ?? "",
  });
  const [leadership, setLeadership] = useState((org.leadership ?? []).map((person: any) => person.name + "|" + person.role).join("\n"));
  const [testimonials, setTestimonials] = useState((org.testimonials ?? []).map((item: any) => item.quote + "|" + item.name).join("\n"));
  const [announcements, setAnnouncements] = useState((org.announcements ?? []).map((item: any) => item.title + "|" + item.body).join("\n"));
  const [message, setMessage] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const patch: any = { ...form };
    patch.leadership = leadership.split("\n").map((line: string) => line.split("|")).filter((parts: string[]) => parts[0]).map(([name, role]: string[]) => ({ name: name.trim(), role: (role ?? "").trim() || "Team" }));
    patch.testimonials = testimonials.split("\n").map((line: string) => line.split("|")).filter((parts: string[]) => parts[0]).map(([quote, name]: string[]) => ({ quote: quote.trim(), name: (name ?? "").trim() || "Employee" }));
    patch.announcements = announcements.split("\n").map((line: string) => line.split("|")).filter((parts: string[]) => parts[0]).map(([title, body]: string[]) => ({ title: title.trim(), body: (body ?? "").trim() || "—" }));
    if (!patch.coverImageUrl) delete patch.coverImageUrl;
    const res = await fetch("/api/employer-branding", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId: org.id, patch }) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? "Branding saved." : data.detail ?? "Could not save branding.");
  }

  return (
    <form onSubmit={save} className="mt-5 grid gap-3">
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Cover image URL<input className="input mt-1" value={form.coverImageUrl} onChange={(event) => setForm({ ...form, coverImageUrl: event.target.value })} /></label>
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>History<textarea className="input mt-1 h-28" value={form.history} onChange={(event) => setForm({ ...form, history: event.target.value })} /></label>
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Leadership (one per line: name|role)<textarea className="input mt-1 h-20" value={leadership} onChange={(event) => setLeadership(event.target.value)} /></label>
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Testimonials (one per line: quote|name)<textarea className="input mt-1 h-20" value={testimonials} onChange={(event) => setTestimonials(event.target.value)} /></label>
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Announcements (one per line: title|body)<textarea className="input mt-1 h-20" value={announcements} onChange={(event) => setAnnouncements(event.target.value)} /></label>
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Diversity<textarea className="input mt-1 h-20" value={form.diversity} onChange={(event) => setForm({ ...form, diversity: event.target.value })} /></label>
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Accessibility<textarea className="input mt-1 h-20" value={form.accessibility} onChange={(event) => setForm({ ...form, accessibility: event.target.value })} /></label>
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Sustainability<textarea className="input mt-1 h-20" value={form.sustainability} onChange={(event) => setForm({ ...form, sustainability: event.target.value })} /></label>
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Pay and benefits<textarea className="input mt-1 h-20" value={form.salaryInfo} onChange={(event) => setForm({ ...form, salaryInfo: event.target.value })} /></label>
      <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Interview insights<textarea className="input mt-1 h-20" value={form.interviewInsights} onChange={(event) => setForm({ ...form, interviewInsights: event.target.value })} /></label>
      <div><button className="btn btn-primary btn-sm" type="submit">Save branding</button>{message ? <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}</div>
    </form>
  );
}
