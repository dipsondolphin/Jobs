import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { DensityToggle } from "@/components/layout/DensityToggle";
import { MotionToggle } from "@/components/layout/MotionToggle";
import { MotionShowcase } from "@/components/ui/MotionShowcase";

export const metadata: Metadata = { title: "Design system", robots: { index: false } };

const COLORS: Array<[string, string, string]> = [
  ["Brand primary", "--brand-primary", "#6D28D9"],
  ["Brand hover", "--brand-hover", "#5B21B6"],
  ["Brand light", "--brand-light", "#EDE9FE"],
  ["Secondary", "--brand-secondary", "#0EA5E9"],
  ["Success", "--color-success", "#047857"],
  ["Warning", "--color-warning", "#92400E"],
  ["Danger", "--color-danger", "#DC2626"],
  ["Info", "--color-info", "#1D4ED8"],
];

export default function DesignSystemPage() {
  return (
    <div className="container-page py-10">
      <p className="eyebrow">Internal</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Dexxa design system</h1>
      <p className="mt-2 max-w-2xl text-sm" style={{ color: "var(--text-secondary)" }}>
        One token source for every Dexxa product. Light, dark and system themes; WCAG 2.2 AA targets; CSS-first motion.
      </p>

      <section className="mt-8">
        <h2 className="section-title">Colour</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {COLORS.map(([label, variable, fallback]) => (
            <div key={label} className="card overflow-hidden">
              <div className="h-16" style={{ background: "var(" + variable + ", " + fallback + ")" }} />
              <div className="p-3">
                <p className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>{label}</p>
                <p className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>{fallback}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="section-title">Typography</h2>
        <div className="card mt-3 space-y-3 p-6">
          <p style={{ fontSize: "2.25rem", fontWeight: 700, lineHeight: 1.15, color: "var(--text-primary)" }}>Display 36 / 700</p>
          <p style={{ fontSize: "1.5rem", fontWeight: 600, lineHeight: 1.3, color: "var(--text-primary)" }}>Heading 24 / 600</p>
          <p style={{ fontSize: "1.125rem", fontWeight: 600, color: "var(--text-primary)" }}>Card heading 18 / 600</p>
          <p style={{ fontSize: "0.875rem", color: "var(--text-secondary)" }}>Body 14 / 400 — Discover verified employers, explore career opportunities and build your professional future.</p>
          <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Caption 12 / 400 · Posted 2 hours ago · Full-time · Remote</p>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="section-title">Themes and density</h2>
        <div className="card mt-3 p-6">
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>Light, dark, system and high-contrast themes; compact, standard and comfortable density. Tokens are the only source of colour.</p>
          <div className="mt-3 flex flex-wrap items-center gap-4"><DensityToggle /><MotionToggle /></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[["Light", "#ffffff", "#0f172a"], ["Dark", "#1e293b", "#f8fafc"], ["High contrast", "#000000", "#ffffff"]].map(([label, bg, fg]) => (
              <div key={label} className="rounded-lg border p-4" style={{ background: bg, color: fg, borderColor: "var(--border)" }}>
                <p className="text-sm font-semibold">{label} preview</p>
                <p className="text-xs">Text must reach 4.5:1 contrast.</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="section-title">Motion and dialogs</h2>
        <div className="card mt-3 p-6">
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>Durations: instant 0ms, fast 120ms, base 200ms, slow 320ms. Reduced motion disables transitions and animations without removing content.</p>
          <MotionShowcase />
        </div>
      </section>

      <section className="mt-10">
        <h2 className="section-title">Actions</h2>
        <div className="card mt-3 flex flex-wrap items-center gap-3 p-6">
          <button className="btn btn-primary">Primary action</button>
          <button className="btn btn-secondary">Secondary action</button>
          <button className="btn btn-ghost">Ghost action</button>
          <button className="btn btn-danger">Delete</button>
          <button className="btn btn-primary" disabled>Disabled</button>
          <button className="btn btn-primary"><span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white" /> Loading</button>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="section-title">Inputs and status</h2>
        <div className="card mt-3 grid gap-4 p-6 sm:grid-cols-2">
          <div><label className="label" htmlFor="ds-input">Default</label><input id="ds-input" className="input" placeholder="Enter your email address" /></div>
          <div><label className="label" htmlFor="ds-invalid">Invalid</label><input id="ds-invalid" className="input" aria-invalid defaultValue="not-an-email" style={{ borderColor: "var(--color-danger)" }} /><p className="mt-1 text-xs" style={{ color: "var(--color-danger)" }}>Invalid email address</p></div>
          <div><label className="label" htmlFor="ds-disabled">Disabled</label><input id="ds-disabled" className="input" disabled placeholder="Unavailable" /></div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">Brand</Badge><Badge tone="success">Success</Badge><Badge tone="warning">Warning</Badge><Badge tone="danger">Danger</Badge><Badge>Neutral</Badge>
          </div>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="section-title">Data display</h2>
        <div className="card mt-3 overflow-hidden">
          <table className="table-base">
            <thead><tr><th>Candidate</th><th>Stage</th><th>Source</th><th>Updated</th></tr></thead>
            <tbody>
              <tr><td style={{ color: "var(--text-primary)" }}>Ifeoma Nwosu</td><td><Badge tone="success">Shortlisted</Badge></td><td>University referral</td><td>2h ago</td></tr>
              <tr><td style={{ color: "var(--text-primary)" }}>Chidi Okonkwo</td><td><Badge tone="brand">Interview</Badge></td><td>Organic search</td><td>5h ago</td></tr>
              <tr><td style={{ color: "var(--text-primary)" }}>Amina Yusuf</td><td><Badge>Submitted</Badge></td><td>Direct</td><td>1d ago</td></tr>
            </tbody>
          </table>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="card p-4"><div className="skeleton h-3 w-24" /><div className="skeleton mt-2 h-6 w-16" /><div className="skeleton mt-2 h-2 w-full" /></div>
          <div className="card p-4"><div className="skeleton h-3 w-24" /><div className="skeleton mt-2 h-6 w-16" /><div className="skeleton mt-2 h-2 w-full" /></div>
          <div className="card p-4"><div className="skeleton h-3 w-24" /><div className="skeleton mt-2 h-6 w-16" /><div className="skeleton mt-2 h-2 w-full" /></div>
        </div>
      </section>
    </div>
  );
}
