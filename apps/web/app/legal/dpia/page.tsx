import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Data protection impact assessment" };

export default function LegalPage() {
  return (
    <article className="container-page max-w-3xl py-10">
      <Link href="/privacy" className="text-xs link">← Privacy</Link>
      <h1 className="mt-2 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Data protection impact assessment</h1>
      <div className="mt-4 space-y-3 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
        {["DPIAs are required for large-scale profiling, automated decision-making, sensitive data, and systematic monitoring.","Template sections: necessity and proportionality, risks to rights and freedoms, mitigations, residual risk, sign-off.","AI-assisted matching and assessment features require a DPIA before customer enablement."].map((paragraph: string) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>Template for review with counsel; not legal advice.</p>
    </article>
  );
}
