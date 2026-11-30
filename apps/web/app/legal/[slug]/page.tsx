import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { pageMetadata } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";

const FALLBACK: Record<string, { title: string; body: string }> = {
  dpa: { title: "Data processing agreement", body: "Data processing terms cover scope, duration, security measures, subprocessors, breach notification within 48 hours, deletion or return on termination, and audit rights." },
  subprocessors: { title: "Subprocessors", body: "Hosting, transactional email, payments and self-hosted monitoring. Customers are notified before adding a new subprocessor." },
  dpia: { title: "Data protection impact assessment", body: "DPIAs cover necessity, proportionality, risks and mitigations for profiling, sensitive data and AI-assisted features." },
  "cross-border": { title: "Cross-border transfers", body: "Transfers outside the region rely on Standard Contractual Clauses and a transfer impact assessment; a transfer register records destination and safeguards." },
  gdpr: { title: "GDPR pack", body: "Lawful basis register, ROPA, DSAR 30-day SLA, DPA, 72-hour breach notification, DPO contact and retention schedule." },
  ndpa: { title: "NDPA pack (Nigeria)", body: "Consent records, data subject requests, breach notification to NITDA, DPO contact and cross-border safeguards." },
  popia: { title: "POPIA pack (South Africa)", body: "Information officer, processing register, direct-marketing rules, breach notification and cross-border adequacy checks." },
  lgpd: { title: "LGPD pack (Brazil)", body: "Legal basis register, data subject portal, portability, anonymisation, incident communication and DPO contact." },
  dpdp: { title: "DPDP pack (India)", body: "Consent manager, purpose limitation, grievance officer, breach intimation and children's data safeguards." },
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const cms = await apiGetSafe<{ post: any }>("/content/posts/" + slug, { post: null });
  return pageMetadata({ title: cms.post?.seo_title ?? cms.post?.title ?? FALLBACK[slug]?.title ?? "Legal", description: cms.post?.seo_description ?? FALLBACK[slug]?.body?.slice(0, 155) ?? "Legal information for Dexxa Jobs OS.", path: "/legal/" + slug });
}

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const cms = await apiGetSafe<{ post: any }>("/content/posts/" + slug, { post: null });
  const content = cms.post ? { title: cms.post.title, body: cms.post.body } : FALLBACK[slug];
  if (!content) notFound();
  return (
    <article className="container-page max-w-3xl py-10">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebPage", name: content.title, url: "https://jobs.dexxabyte.com/legal/" + slug }} />
      <h1 className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>{content.title}</h1>
      <div className="mt-4 whitespace-pre-line text-sm leading-6" style={{ color: "var(--text-secondary)" }}>{content.body}</div>
      <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>Template for review with counsel; not legal advice.</p>
    </article>
  );
}
