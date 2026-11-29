import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Cross-border transfers" };

export default function LegalPage() {
  return (
    <article className="container-page max-w-3xl py-10">
      <Link href="/privacy" className="text-xs link">← Privacy</Link>
      <h1 className="mt-2 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Cross-border transfers</h1>
      <div className="mt-4 space-y-3 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
        {["Primary processing is in the customer-selected region; backups may replicate within the same jurisdiction.","Transfers outside the region rely on Standard Contractual Clauses and a transfer impact assessment.","A transfer register records destination, safeguard, and review date."].map((paragraph: string) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>Template for review with counsel; not legal advice.</p>
    </article>
  );
}
