import type { Metadata } from "next";
import Link from "next/link";
import { apiGetSafe } from "@/lib/api";
import { pageMetadata } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";

export const metadata = pageMetadata({ title: "Help centre — guides and answers", description: "Answers on applications, profiles, salaries, employers and privacy.", path: "/help" });
export default async function HelpPage() {
  const data = await apiGetSafe<{ articles: any[] }>("/support/articles", { articles: [] });
  return (
    <div className="container-page max-w-3xl py-10">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: data.articles.slice(0, 20).map((article) => ({ "@type": "Question", name: article.title, acceptedAnswer: { "@type": "Answer", text: article.body } })) }} />
      <p className="eyebrow">Help centre</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Guides and answers</h1>
      <div className="mt-5 space-y-3">
        {data.articles.map((article) => (
          <article key={article.slug} className="card p-5">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{article.title}</h2>
            <p className="mt-1 whitespace-pre-line text-sm" style={{ color: "var(--text-secondary)" }}>{article.body}</p>
          </article>
        ))}
        {data.articles.length === 0 ? <p className="card p-5 text-sm" style={{ color: "var(--text-muted)" }}>No articles published yet.</p> : null}
      </div>
      <Link href="/support" className="btn btn-primary btn-sm mt-4">Contact support</Link>
    </div>
  );
}
