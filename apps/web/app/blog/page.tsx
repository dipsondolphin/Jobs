import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({ title: "Dexxa journal — hiring, pay and talent mobility", description: "Reporting and practical guides on hiring, salary transparency and talent mobility across Africa and beyond.", path: "/blog" });

const POSTS = [
  {
    "slug": "salary-transparency-2026",
    "title": "Salary transparency is becoming the default",
    "excerpt": "Employers that publish ranges receive more qualified applications and spend less time negotiating."
  },
  {
    "slug": "verified-hiring-nigeria",
    "title": "What verified hiring means in Nigeria",
    "excerpt": "Verification is more than a badge — it changes how candidates evaluate risk."
  },
  {
    "slug": "career-passport-graduates",
    "title": "A career passport for graduates",
    "excerpt": "Projects, certifications and references should travel with you, not disappear in a PDF."
  }
];

export default function BlogIndex() {
  return (
    <div className="container-page max-w-3xl py-10">
      <p className="eyebrow">Dexxa journal</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Notes on hiring and pay</h1>
      <div className="mt-6 space-y-3">
        {POSTS.map((post) => (
          <Link key={post.slug} href={"/blog/" + post.slug} className="card block p-5 hover:opacity-90">
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>{post.title}</h2>
            <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{post.excerpt}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
