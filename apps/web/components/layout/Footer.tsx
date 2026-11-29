import Link from "next/link";

const COLUMNS = [
  { title: "Platform", links: [["Jobs", "/jobs"], ["Companies", "/companies"], ["Universities", "/universities"], ["Career passport", "/students"], ["Pricing", "/pricing"]] },
  { title: "For employers", links: [["Employer portal", "/employer"], ["Post a job", "/employer/jobs/new"], ["Recruitment ATS", "/employer/ats"], ["Trust & safety", "/trust"], ["Status", "/status"]] },
  { title: "Developers", links: [["API reference", "/api/v1/openapi.json"], ["Developer portal", "/developers"], ["Design system", "/design-system"], ["Security", "/security"]] },
];

export function Footer() {
  return (
    <footer className="mt-20 border-t" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
      <div className="container-page grid gap-10 py-12 md:grid-cols-4">
        <div>
          <p className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>Dexxa Jobs OS</p>
          <p className="mt-2 max-w-xs text-sm" style={{ color: "var(--text-muted)" }}>
            The global employment operating system: jobs, talent, career development and recruitment operations in one platform.
          </p>
          <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>© {new Date().getFullYear()} DexxaByte. All rights reserved.</p>
        </div>
        {COLUMNS.map((column) => (
          <div key={column.title}>
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>{column.title}</p>
            <ul className="mt-3 space-y-2">
              {column.links.map(([label, href]) => (
                <li key={href}><Link className="text-sm" style={{ color: "var(--text-secondary)" }} href={href}>{label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t py-5" style={{ borderColor: "var(--border)" }}>
        <div className="container-page flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
          <span>Nigeria-first, global-ready. English · French · Yoruba · Hausa · Igbo · العربية</span>
          <span>Accessibility target: WCAG 2.2 AA</span>
        </div>
      </div>
    </footer>
  );
}
