import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import Link from "next/link";
import { GraduationCap, Award, Route, Target, Users } from "lucide-react";

export const metadata = pageMetadata({ title: "Career passport for students and graduates", description: "Free career passport, graduate programmes, internships, readiness tracking and employer matching for students.", path: "/students" });

const FEATURES = [
  { icon: GraduationCap, title: "Career passport", body: "A verified, shareable record of your programme, milestones, skills and credentials — free at the basic level." },
  { icon: Target, title: "Readiness milestones", body: "Profile, CV, assessment, mock interview, first application and first offer. You always know the next step." },
  { icon: Route, title: "Graduate marketplace", body: "Trainee programmes, internships, industrial attachments, apprenticeships and research assistantships." },
  { icon: Users, title: "Cohorts", body: "Join your graduating class with an invitation code and move through recruitment season together." },
  { icon: Award, title: "Verified credentials", body: "Institutions can verify academic records and issue digital badges you can attach to applications." },
  { icon: GraduationCap, title: "Career plans", body: "Structured plans for each year of study and your first five years of employment." },
];

export default function StudentsPage() {
  return (
    <div>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebPage", name: "Career passport for students and graduates", url: "https://jobs.dexxabyte.com/students" }} />
      <section style={{ background: "linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)" }} className="text-white">
        <div className="container-page grid gap-8 py-14 md:grid-cols-2 md:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] opacity-80">Dexxa Student Career Passport</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">Your future begins here</h1>
            <p className="mt-3 max-w-lg text-sm opacity-90">
              Build a career passport before you graduate, discover graduate programmes and internships, and let employers see verified evidence of what you can do.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/register?kind=student" className="btn bg-white text-sm" style={{ color: "#4c1d95" }}>Create free passport</Link>
              <Link href="/jobs?q=graduate" className="btn border border-white/40 text-sm text-white">Browse graduate roles</Link>
            </div>
          </div>
          <div className="rounded-2xl bg-white/10 p-5 backdrop-blur">
            <p className="text-xs uppercase tracking-wide opacity-80">Career readiness</p>
            <div className="mt-2 flex items-end gap-3">
              <p className="text-5xl font-bold">78%</p>
              <p className="pb-2 text-xs opacity-80">6 of 8 milestones</p>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full w-[78%] rounded-full bg-white" /></div>
            <ul className="mt-4 space-y-2 text-sm">
              {["Complete professional profile", "Create your first CV", "Complete career assessment", "Complete mock interview", "Apply for graduate programmes"].map((item, index) => (
                <li key={item} className="flex items-center gap-2">
                  <span className={"flex h-4 w-4 items-center justify-center rounded-full text-[10px] " + (index < 3 ? "bg-white text-[#4c1d95]" : "border border-white/50")}>{index < 3 ? "✓" : ""}</span>
                  <span className={index < 3 ? "opacity-90" : "opacity-70"}>{item}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[11px] opacity-70">Readiness is a preparation indicator, not a judgement of employability.</p>
          </div>
        </div>
      </section>

      <div className="container-page py-12">
        <h2 className="section-title">Everything you need to get hired</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <div key={title} className="card p-5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ background: "var(--brand-subtle)", color: "var(--brand-primary)" }}><Icon size={18} /></span>
              <h3 className="mt-3 text-base font-semibold" style={{ color: "var(--text-primary)" }}>{title}</h3>
              <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>{body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
