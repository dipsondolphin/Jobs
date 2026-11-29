import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "A career passport for graduates", description: "Projects, certifications and references should travel with you, not disappear in a PDF." };

export default function Post() {
  return (
    <article className="container-page max-w-3xl py-10">
      <Link href="/blog" className="text-xs link">← Journal</Link>
      <h1 className="mt-2 text-3xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>A career passport for graduates</h1>
      <div className="mt-4 space-y-3 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
        {["The student career passport links academic milestones, projects and verified credentials to a shareable profile. Graduates can share it with employers without rebuilding a CV for every application."].map((paragraph: string) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <Link href="/jobs" className="btn btn-primary btn-sm mt-6">Browse verified jobs</Link>
    </article>
  );
}
