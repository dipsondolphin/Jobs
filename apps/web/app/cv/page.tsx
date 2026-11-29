import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Download, ArrowLeft } from "lucide-react";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "CV studio" };
export const dynamic = "force-dynamic";

interface PageProps { searchParams: Promise<{ template?: string }> }

export default async function CvPage({ searchParams }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/login?next=/cv");
  const { template = "classic" } = await searchParams;
  const data = await apiGetSafe<any>("/candidates/me", { profile: null, experiences: [], educations: [], skills: [], certifications: [], projects: [] }, { token: session.token });
  const profile = data.profile ?? {};
  const name = profile.full_name ?? session.user.email.split("@")[0];
  const contact = [profile.city, profile.country, session.user.email, profile.phone].filter(Boolean).join(" · ");

  return (
    <div className="container-page py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Document studio</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>CV studio</h1>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>Generated from your profile. ATS-readable PDF, one page per A4 layout.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/profile" className="btn btn-secondary"><ArrowLeft size={14} /> Edit profile</Link>
          <a href="/api/cv" className="btn btn-primary"><Download size={14} /> Download PDF</a>
        </div>
      </div>

      <div className="mt-5 flex gap-2">
        {["classic", "modern"].map((option) => (
          <Link key={option} href={"/cv?template=" + option}
            className={option === template ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
            aria-current={option === template ? "page" : undefined}>
            {option === "classic" ? "Classic" : "Modern"}
          </Link>
        ))}
      </div>

      <div className={"mt-6 rounded-xl bg-white p-10 shadow-lg " + (template === "modern" ? "border-l-8" : "border")}
        style={{ color: "#0f172a", borderColor: template === "modern" ? "#6d28d9" : "#e2e8f0", maxWidth: 820 }}>
        <header className="border-b pb-4" style={{ borderColor: "#e2e8f0" }}>
          <h2 className="text-3xl font-bold tracking-tight">{name}</h2>
          {profile.headline ? <p className="mt-1 text-base" style={{ color: "#334155" }}>{profile.headline}</p> : null}
          {contact ? <p className="mt-1 text-xs" style={{ color: "#64748b" }}>{contact}</p> : null}
          {[profile.linkedin_url, profile.github_url, profile.website_url].filter(Boolean).length ? (
            <p className="mt-0.5 text-xs" style={{ color: "#64748b" }}>{[profile.linkedin_url, profile.github_url, profile.website_url].filter(Boolean).join(" · ")}</p>
          ) : null}
        </header>

        {profile.summary ? (
          <section className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-widest" style={{ color: "#6d28d9" }}>Profile</h3>
            <p className="mt-1 text-sm leading-relaxed" style={{ color: "#334155" }}>{profile.summary}</p>
          </section>
        ) : null}

        {data.experiences?.length ? (
          <section className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-widest" style={{ color: "#6d28d9" }}>Experience</h3>
            <ul className="mt-2 space-y-3">
              {data.experiences.map((experience: any) => (
                <li key={experience.id}>
                  <p className="text-sm font-semibold">{experience.title} — {experience.company}</p>
                  <p className="text-xs" style={{ color: "#64748b" }}>
                    {String(experience.start_date).slice(0, 7)} – {experience.is_current ? "Present" : experience.end_date ? String(experience.end_date).slice(0, 7) : ""}
                  </p>
                  {experience.description ? <p className="mt-1 text-sm" style={{ color: "#334155" }}>{experience.description}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {data.educations?.length ? (
          <section className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-widest" style={{ color: "#6d28d9" }}>Education</h3>
            <ul className="mt-2 space-y-1">
              {data.educations.map((education: any) => (
                <li key={education.id} className="text-sm">{[education.qualification, education.institution].filter(Boolean).join(", ")}{education.end_year ? " (" + education.end_year + ")" : ""}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {data.skills?.length ? (
          <section className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-widest" style={{ color: "#6d28d9" }}>Skills</h3>
            <p className="mt-1 text-sm" style={{ color: "#334155" }}>{data.skills.map((skill: any) => skill.skill + " (" + skill.level + ")").join(", ")}</p>
          </section>
        ) : null}

        {data.certifications?.length ? (
          <section className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-widest" style={{ color: "#6d28d9" }}>Certifications</h3>
            <ul className="mt-2 space-y-1">
              {data.certifications.map((certification: any) => <li key={certification.id} className="text-sm">{certification.name}{certification.issuer ? " — " + certification.issuer : ""}{certification.issued_year ? " (" + certification.issued_year + ")" : ""}</li>)}
            </ul>
          </section>
        ) : null}

        {data.projects?.length ? (
          <section className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-widest" style={{ color: "#6d28d9" }}>Projects</h3>
            <ul className="mt-2 space-y-2">
              {data.projects.map((project: any) => (
                <li key={project.id}>
                  <p className="text-sm font-semibold">{project.name}{project.technologies?.length ? " [" + project.technologies.join(", ") + "]" : ""}</p>
                  {project.description ? <p className="text-sm" style={{ color: "#334155" }}>{project.description}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <p className="mt-4 max-w-2xl text-xs" style={{ color: "var(--text-muted)" }}>
        The PDF export uses a single-column, text-only A4 layout with standard fonts, which parses reliably in applicant tracking systems.
        Template gallery, DOCX export and version history are tracked in the register as remaining CVB work.
      </p>
    </div>
  );
}
