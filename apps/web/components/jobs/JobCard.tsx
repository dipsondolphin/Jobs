import Link from "next/link";
import { MapPin, BadgeCheck, Wallet, Clock } from "lucide-react";
import { CompanyLogo } from "@/components/Logo";
import { formatSalary, timeAgo, titleCase } from "@/lib/format";
import type { JobCardData } from "@/lib/types";

export function JobCard({ job, compact = false }: { job: JobCardData; compact?: boolean }) {
  const salary = formatSalary(job.salaryMin, job.salaryMax, job.currency, job.salaryPeriod);
  return (
    <article className="card card-hover p-5">
      <div className="flex items-start gap-4">
        <CompanyLogo name={job.companyName} logoUrl={job.companyLogoUrl} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold leading-snug" style={{ color: "var(--text-primary)" }}>
                <Link href={"/jobs/" + job.id} className="hover:underline" style={{ textDecorationColor: "var(--brand-primary)" }}>{job.title}</Link>
              </h3>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm" style={{ color: "var(--text-secondary)" }}>
                {job.companyName}
                {job.companyVerified ? <BadgeCheck size={14} aria-label="Verified employer" style={{ color: "var(--brand-primary)" }} /> : null}
              </p>
            </div>
            {job.featured ? <span className="badge badge-brand">Sponsored</span> : null}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
            <span className="inline-flex items-center gap-1"><MapPin size={13} />{job.isRemote ? "Remote" : [job.city, job.country].filter(Boolean).join(", ")}</span>
            <span className="inline-flex items-center gap-1"><Clock size={13} />{titleCase(job.employmentType)}</span>
            {salary ? <span className="inline-flex items-center gap-1 font-medium" style={{ color: "var(--text-secondary)" }}><Wallet size={13} />{salary}</span> : null}
          </div>

          {!compact && job.skills.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {job.skills.slice(0, 4).map((skill) => <span key={skill} className="badge">{skill}</span>)}
              {job.isGraduateFriendly ? <span className="badge badge-success">Graduate friendly</span> : null}
              {job.visaSponsorship ? <span className="badge badge-brand">Visa sponsorship</span> : null}
            </div>
          ) : null}
        </div>
        <span className="hidden shrink-0 text-xs sm:block" style={{ color: "var(--text-muted)" }}>{timeAgo(job.postedAt)}</span>
      </div>
    </article>
  );
}
