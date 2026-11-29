import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Data processing agreement" };

export default function LegalPage() {
  return (
    <article className="container-page max-w-3xl py-10">
      <Link href="/privacy" className="text-xs link">← Privacy</Link>
      <h1 className="mt-2 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Data processing agreement</h1>
      <div className="mt-4 space-y-3 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
        {["This DPA template covers processing on behalf of employer customers: scope, duration, nature and purpose of processing, categories of data subjects, subprocessors, security measures, breach notification within 48 hours, deletion or return on termination, and audit rights.","Signed DPAs are executed with each customer; contact legal@dexxabyte.com."].map((paragraph: string) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>Template for review with counsel; not legal advice.</p>
    </article>
  );
}
