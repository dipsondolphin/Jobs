import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "POPIA pack (South Africa)" };

export default function LegalPage() {
  return (
    <article className="container-page max-w-3xl py-10">
      <Link href="/privacy" className="text-xs link">← Privacy</Link>
      <h1 className="mt-2 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>POPIA pack (South Africa)</h1>
      <div className="mt-4 space-y-3 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
        {["Information officer appointment, processing register, consent and direct-marketing rules, breach notification to the Information Regulator, cross-border adequacy checks."].map((paragraph: string) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>Template for review with counsel; not legal advice.</p>
    </article>
  );
}
