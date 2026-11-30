import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata, articleJsonLd } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";

export const metadata = pageMetadata({ title: "What verified hiring means in Nigeria", description: "Verification is more than a badge — it changes how candidates evaluate risk.", path: "/blog/verified-hiring-nigeria", type: "article", image: "/api/og/default" });

export default function Post() {
  return (
    <article className="container-page max-w-3xl py-10">
      <JsonLd data={articleJsonLd({ title: "What verified hiring means in Nigeria", description: "Verification is more than a badge — it changes how candidates evaluate risk.", path: "/blog/verified-hiring-nigeria", author: "Dexxa editorial" })} />
      <Link href="/blog" className="text-xs link">← Journal</Link>
      <h1 className="mt-2 text-3xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>What verified hiring means in Nigeria</h1>
      <div className="mt-4 space-y-3 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
        {["Fraudulent vacancies damage trust in online hiring. Our verification workflow checks employer registration, domain and review signals before a badge is issued.","Candidates can also report suspicious vacancies; every report is audited and reviewed."].map((paragraph: string) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <Link href="/jobs" className="btn btn-primary btn-sm mt-6">Browse verified jobs</Link>
    </article>
  );
}
