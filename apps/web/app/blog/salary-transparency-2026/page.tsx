import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata, articleJsonLd } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";

export const metadata = pageMetadata({ title: "Salary transparency is becoming the default", description: "Employers that publish ranges receive more qualified applications and spend less time negotiating.", path: "/blog/salary-transparency-2026", type: "article", image: "/api/og/default" });

export default function Post() {
  return (
    <article className="container-page max-w-3xl py-10">
      <JsonLd data={articleJsonLd({ title: "Salary transparency is becoming the default", description: "Employers that publish ranges receive more qualified applications and spend less time negotiating.", path: "/blog/salary-transparency-2026", author: "Dexxa editorial" })} />
      <Link href="/blog" className="text-xs link">← Journal</Link>
      <h1 className="mt-2 text-3xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Salary transparency is becoming the default</h1>
      <div className="mt-4 space-y-3 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
        {["Candidates increasingly filter out roles without a salary range. On Dexxa Jobs OS, postings with a published range receive materially more applications and fewer drop-offs.","Transparency also improves negotiation: when both sides start from a benchmark, conversations move from guessing to scope, growth and total compensation."].map((paragraph: string) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <Link href="/jobs" className="btn btn-primary btn-sm mt-6">Browse verified jobs</Link>
    </article>
  );
}
