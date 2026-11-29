import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NewsletterForm } from "@/components/marketing/NewsletterForm";

const PAGES: Record<string, { title: string; lead: string; sections: Array<[string, string]> }> = {
  "about": {
    "title": "About Dexxa Jobs OS",
    "lead": "A Nigeria-first, globally ready employment platform for verified hiring and career growth.",
    "sections": [
      [
        "Why we exist",
        "Hiring is still fragmented across spreadsheets, inboxes and disconnected tools. Dexxa Jobs OS unifies jobs, talent, universities, progression and payroll in one operating system."
      ],
      [
        "How we work",
        "Microservices, event-driven data, verified employers and privacy-first salary intelligence. Every action is audited and every service fails independently."
      ]
    ]
  },
  "careers": {
    "title": "Careers at Dexxa",
    "lead": "Build the employment infrastructure for a continent.",
    "sections": [
      [
        "Open roles",
        "We hire across engineering, product, design, data and customer success. Every vacancy is published on our own job board."
      ],
      [
        "How we hire",
        "Structured interviews, transparent scorecards and a response within ten working days."
      ]
    ]
  },
  "graduates": {
    "title": "For graduates",
    "lead": "From campus to first role with verified employers.",
    "sections": [
      [
        "Graduate jobs",
        "Entry-level roles from employers who commit to structured onboarding."
      ],
      [
        "Career passport",
        "Your shareable profile carries projects, certifications and references — not just a CV."
      ]
    ]
  },
  "internships": {
    "title": "Internships and placements",
    "lead": "Real projects, real mentorship, real outcomes.",
    "sections": [
      [
        "Find an internship",
        "Browse internships filtered by duration, stipend and study level."
      ],
      [
        "For employers",
        "Publish structured internships with learning objectives and named supervisors."
      ]
    ]
  },
  "remote": {
    "title": "Remote jobs",
    "lead": "Work across borders with transparent pay.",
    "sections": [
      [
        "Remote-first roles",
        "Filter by timezone, arrangement and work authorisation."
      ],
      [
        "Fair pay",
        "Remote roles display the salary range and currency before you apply."
      ]
    ]
  },
  "freelance": {
    "title": "Freelance and contract work",
    "lead": "Short engagements with clear scope.",
    "sections": [
      [
        "Contract roles",
        "Day-rate and fixed-scope engagements from verified organisations."
      ],
      [
        "Getting paid",
        "Milestone-based terms are stated up front."
      ]
    ]
  },
  "employers": {
    "title": "For employers",
    "lead": "Hire verified talent with an auditable pipeline.",
    "sections": [
      [
        "Publish vacancies",
        "Structured postings, salary transparency, moderation and distribution."
      ],
      [
        "Run the pipeline",
        "Stages, scorecards, talent pools, automation and onboarding in one place."
      ]
    ]
  },
  "recruiters": {
    "title": "For recruiters",
    "lead": "Manage multiple clients without losing context.",
    "sections": [
      [
        "Client workspaces",
        "Separate pipelines, notes and reports per client organisation."
      ],
      [
        "Compliance",
        "Consent, retention windows and audited access are built in."
      ]
    ]
  },
  "partners": {
    "title": "Partners",
    "lead": "Universities, training providers and employer networks.",
    "sections": [
      [
        "University partnerships",
        "Connect graduates to verified entry-level roles."
      ],
      [
        "Referral programme",
        "Earn rewards for successful placements with tracked, auditable rewards."
      ]
    ]
  },
  "developers": {
    "title": "Developer API",
    "lead": "Build on the same contracts the platform uses.",
    "sections": [
      [
        "REST API",
        "Versioned endpoints with RFC 9457 errors, request IDs and idempotency keys."
      ],
      [
        "Events",
        "Signed webhooks and a transactional outbox guarantee delivery."
      ]
    ]
  },
  "help": {
    "title": "Help centre",
    "lead": "Answers for candidates, employers and universities.",
    "sections": [
      [
        "Candidates",
        "Profile, CV, applications, interviews and salary tools. Contact support@dexxabyte.com for account issues."
      ],
      [
        "Employers",
        "Billing, job publishing, ATS and verification. Contact support@dexxabyte.com with your organisation id."
      ]
    ]
  },
  "trust": {
    "title": "Trust and security",
    "lead": "Security, privacy and platform reliability.",
    "sections": [
      [
        "Security controls",
        "Argon2id password hashing, MFA, short-lived tokens, RBAC, rate limiting, signed webhooks and immutable audit logs."
      ],
      [
        "Reliability",
        "Independent services with health checks and a public status page. Failures are isolated by design."
      ]
    ]
  },
  "cookies": {
    "title": "Cookie policy",
    "lead": "How we use cookies and similar technology.",
    "sections": [
      [
        "Essential cookies",
        "Session and security cookies are required for sign-in and cannot be disabled."
      ],
      [
        "Analytics",
        "Analytics cookies are only set after you consent. You can change your choice at any time."
      ]
    ]
  },
  "accessibility": {
    "title": "Accessibility statement",
    "lead": "Our commitment to WCAG 2.2 AA.",
    "sections": [
      [
        "What we do",
        "Semantic HTML, visible focus states, reduced-motion support, high-contrast theme, keyboard navigation and labelled controls."
      ],
      [
        "Feedback",
        "Email accessibility@dexxabyte.com and we will respond within five working days."
      ]
    ]
  },
  "terms": {
    "title": "Terms of service",
    "lead": "The rules for using Dexxa Jobs OS.",
    "sections": [
      [
        "Accounts",
        "You must provide accurate information, keep credentials secure and comply with applicable employment law."
      ],
      [
        "Content",
        "Employers are responsible for the accuracy of vacancies. We may remove listings that violate policy."
      ],
      [
        "Liability",
        "The platform is provided as-is to the extent permitted by law; nothing here excludes statutory rights."
      ]
    ]
  },
  "privacy": {
    "title": "Privacy policy",
    "lead": "What we collect, why, and your rights.",
    "sections": [
      [
        "Data we process",
        "Account, profile, application and billing data needed to operate the service. Salary submissions are aggregated and privacy-thresholded."
      ],
      [
        "Your rights",
        "Access, correction, export and deletion. Email privacy@dexxabyte.com; we respond within 30 days."
      ],
      [
        "Retention",
        "Document and account retention follows the configured retention window and legal obligations."
      ]
    ]
  },
  "contact": {
    "title": "Contact us",
    "lead": "We answer within one working day.",
    "sections": [
      [
        "Support",
        "support@dexxabyte.com — account, billing and hiring questions."
      ],
      [
        "Privacy",
        "privacy@dexxabyte.com — data access and deletion requests."
      ],
      [
        "Press",
        "press@dexxabyte.com — media and partnerships."
      ]
    ]
  },
  "press": {
    "title": "Newsroom",
    "lead": "Company announcements and media resources.",
    "sections": [
      [
        "Media enquiries",
        "press@dexxabyte.com"
      ],
      [
        "Brand assets",
        "The Dexxa name and marks may be used for editorial coverage of the platform."
      ]
    ]
  },
  "blog": {
    "title": "Dexxa journal",
    "lead": "Notes on hiring, pay transparency and building for Africa.",
    "sections": [
      [
        "Latest",
        "We publish monthly on salary intelligence, verified hiring and talent mobility."
      ],
      [
        "Contribute",
        "Email editors@dexxabyte.com with a pitch."
      ]
    ]
  },
  "newsletter": {
    "title": "Newsletter",
    "lead": "Monthly hiring and salary insights. No spam.",
    "sections": [
      [
        "What you get",
        "Salary benchmarks, hiring trends and product updates. Unsubscribe in one click."
      ]
    ]
  }
};

export function generateStaticParams() {
  return Object.keys(PAGES).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = PAGES[slug];
  if (!page) return { title: "Not found" };
  return { title: page.title, description: page.lead, alternates: { canonical: "/" + slug } };
}

export default async function PublicInfoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = PAGES[slug];
  if (!page) notFound();
  return (
    <div className="container-page max-w-3xl py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: page.title, description: page.lead, url: "/" + slug }) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: "/" }, { "@type": "ListItem", position: 2, name: page.title, item: "/" + slug }] }) }} />
      <p className="eyebrow">Dexxa Jobs OS</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>{page.title}</h1>
      <p className="mt-3 text-base" style={{ color: "var(--text-secondary)" }}>{page.lead}</p>
      <div className="mt-8 space-y-6">
        {page.sections.map(([heading, body]) => (
          <section key={heading}>
            <h2 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>{heading}</h2>
            <p className="mt-1 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>{body}</p>
          </section>
        ))}
      </div>
      {slug === "newsletter" ? <div className="mt-8"><NewsletterForm /></div> : null}
      <div className="mt-10 flex flex-wrap gap-3">
        <Link href="/jobs" className="btn btn-primary btn-sm">Browse jobs</Link>
        <Link href="/pricing" className="btn btn-secondary btn-sm">Pricing</Link>
        <Link href="/help" className="btn btn-secondary btn-sm">Help centre</Link>
      </div>
    </div>
  );
}
