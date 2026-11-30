import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Bell, Briefcase, FileText, UserRound } from "lucide-react";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { MilestoneList } from "@/components/dashboard/MilestoneList";
import { timeAgo } from "@/lib/format";
import { SavedSearches } from "@/components/dashboard/SavedSearches";
import { InvitationActions } from "@/components/dashboard/InvitationActions";
import { DashboardCustomizer } from "@/components/dashboard/DashboardCustomizer";

export const metadata: Metadata = { title: "Candidate dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/dashboard");
  const token = session.token;

  const [applications, candidate, passport, notifications, saved, interviews, assessments, threads, savedJobsResult, referrals, passkeys, invitations, activity] = await Promise.all([
    apiGetSafe<{ applications: any[] }>("/applications/me", { applications: [] }, { token }),
    apiGetSafe<any>("/candidates/me", { completeness: { score: 0, missing: [] }, profile: null, documents: [] }, { token }),
    apiGetSafe<any>("/career/passport", { passport: null, milestones: [] }, { token }),
    apiGetSafe<{ notifications: any[]; unread?: number }>("/notifications", { notifications: [] }, { token }),
    apiGetSafe<{ savedSearches: any[] }>("/search/saved", { savedSearches: [] }, { token }),
    apiGetSafe<{ interviews: any[] }>("/interviews/me", { interviews: [] }, { token }),
    apiGetSafe<{ assessments: any[] }>("/applications/me/assessments", { assessments: [] }, { token }),
    apiGetSafe<{ threads: any[] }>("/applications/me/messages", { threads: [] }, { token }),
    apiGetSafe<{ jobIds: string[] }>("/candidates/me/saved-jobs", { jobIds: [] }, { token }),
    apiGetSafe<any>("/referrals/me", { referral: null }, { token }),
    apiGetSafe<{ passkeys: any[] }>("/auth/passkeys", { passkeys: [] }, { token }),
    apiGetSafe<{ invitations: any[] }>("/invitations/me", { invitations: [] }, { token }),
    apiGetSafe<{ distinct_searches: number; distinct_views: number }>("/candidates/me/activity/summary", { distinct_searches: 0, distinct_views: 0 }, { token }),
  ]);
  const topSkill = candidate.skills?.[0]?.skill ?? candidate.profile?.headline?.split(" ")[0];
  const recommendations = topSkill ? await apiGetSafe<{ jobs: any[] }>("/search/jobs?q=" + encodeURIComponent(topSkill) + "&limit=4", { jobs: [] }, { token }) : { jobs: [] };
  const ownedSkills = new Set((candidate.skills ?? []).map((item: any) => String(item.skill).toLowerCase()));
  const requestedSkills = new Set<string>();
  for (const job of recommendations.jobs ?? []) for (const skill of job.skills ?? []) requestedSkills.add(skill);
  const skillGaps = [...requestedSkills].filter((skill) => !ownedSkills.has(skill.toLowerCase())).slice(0, 6);
  const savedJobDetails = (await Promise.all(savedJobsResult.jobIds.slice(0, 4).map((jobId) => apiGetSafe<any>("/jobs/" + jobId, { job: null })))).map((result) => result.job).filter(Boolean);
  const salaryInsight = candidate.profile?.headline
    ? await apiGetSafe<any>("/salaries/benchmark?title=" + encodeURIComponent(candidate.profile.headline) + "&country=" + (candidate.profile.country ?? "NG"), { suppressed: true }, { token })
    : { suppressed: true };

  const unread = notifications.notifications.filter((n) => !n.read_at).length;

  return (
    <div className="container-page py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Candidate workspace</p>
          <div className="flex items-center gap-3"><h1 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Welcome back, {session.user.email.split("@")[0]}</h1>
          <DashboardCustomizer /></div>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>{unread} unread notifications · {applications.applications.length} applications</p>
        </div>
        <div className="flex gap-2">
          <Link href="/jobs" className="btn btn-primary">Find jobs</Link>
          <Link href="/profile" className="btn btn-secondary">Edit profile</Link>
          <Link href="/career" className="btn btn-secondary">Career passport</Link>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {[
          { label: "Profile completeness", value: (candidate.completeness?.score ?? 0) + "%", hint: (candidate.completeness?.missing?.length ?? 0) + " items remaining", icon: UserRound },
          { label: "Career readiness", value: (passport.passport?.readiness ?? 0) + "%", hint: "Passport milestones", icon: FileText },
          { label: "Active applications", value: applications.applications.filter((a) => !["rejected", "withdrawn", "hired"].includes(a.status)).length, hint: "In progress", icon: Briefcase },
        ].map(({ label, value, hint, icon: Icon }) => (
          <div key={label} className="card p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>{label}</p>
              <Icon size={16} style={{ color: "var(--brand-primary)" }} />
            </div>
            <p className="mt-2 text-3xl font-semibold" style={{ color: "var(--text-primary)" }}>{value}</p>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>{hint}</p>
          </div>
        ))}
      </div>

      <section className="card mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Your job-search funnel</h2>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Searches and views are tracked from this account; applications, interviews and offers are all-time.</p>
          </div>
          <div className="flex gap-2"><Link href="/jobs" className="btn btn-secondary btn-sm">Find jobs</Link><Link href="/applications" className="btn btn-primary btn-sm">My applications</Link></div>
        </div>
        {(() => {
          const apps = applications.applications;
          const applied = apps.length;
          const interviewing = apps.filter((a) => ["interview", "offer", "hired"].includes(a.status)).length;
          const offers = apps.filter((a) => ["offer", "hired"].includes(a.status)).length;
          const hires = apps.filter((a) => a.status === "hired").length;
          const searches = activity.distinct_searches ?? 0;
          const views = activity.distinct_views ?? 0;
          const pct = (to: number, from: number) => (from ? Math.round((to / from) * 100) : 0);
          const stages = [
            { label: "Searches", value: searches, href: "/jobs" },
            { label: "Jobs viewed", value: views, href: "/jobs" },
            { label: "Applied", value: applied, href: "/applications" },
            { label: "Interviewing", value: interviewing, href: "/applications" },
            { label: "Offers", value: offers, href: "/applications/offers" },
            { label: "Hired", value: hires, href: "/applications" },
          ];
          const max = Math.max(1, ...stages.map((stage) => stage.value));
          return (
            <>
              <ol className="mt-4 grid gap-2 sm:grid-cols-6">
                {stages.map((stage) => (
                  <li key={stage.label} className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
                    <Link href={stage.href} className="text-xs" style={{ color: "var(--text-muted)" }}>{stage.label}</Link>
                    <p className="mt-1 text-xl font-semibold" style={{ color: "var(--text-primary)" }}>{stage.value}</p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded" style={{ background: "var(--surface-secondary)" }}><div className="h-full" style={{ width: Math.round((stage.value / max) * 100) + "%", background: "var(--color-primary)" }} /></div>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>Search → view {pct(views, searches)}% · View → apply {pct(applied, views)}% · Apply → interview {pct(interviewing, applied)}% · Interview → offer {pct(offers, interviewing)}%</p>
              {(candidate.completeness?.missing?.length ?? 0) > 0 ? <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>Next action: complete {(candidate.completeness.missing.length)} profile items to improve match quality · <Link href="/profile" className="link">Edit profile</Link></p> : null}
            </>
          );
        })()}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: "var(--border)" }}>
              <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>My applications</h2>
              <Link href="/jobs" className="link text-xs">Find more roles</Link>
            </div>
            {applications.applications.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>You have not applied to any role yet.</p>
                <Link href="/jobs" className="btn btn-primary mt-3">Browse vacancies</Link>
              </div>
            ) : (
              <table className="table-base">
                <thead><tr><th>Role</th><th>Status</th><th>Applied</th><th /></tr></thead>
                <tbody>
                  {applications.applications.map((application) => (
                    <tr key={application.id}>
                      <td style={{ color: "var(--text-primary)" }}>{application.job_title}</td>
                      <td><StatusBadge status={application.status} /></td>
                      <td>{timeAgo(application.created_at)}</td>
                      <td className="text-right"><Link href={"/jobs/" + application.job_id} className="link text-xs">View job</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="card p-5">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Saved searches</h2>
            <SavedSearches initial={saved.savedSearches} />
          </section>

          <section className="card p-5">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Notifications</h2>
            <ul className="mt-3 divide-y" style={{ borderColor: "var(--border)" }}>
              {notifications.notifications.length === 0 ? <li className="py-3 text-sm" style={{ color: "var(--text-muted)" }}>No notifications yet.</li> :
                notifications.notifications.slice(0, 8).map((notification) => (
                  <li key={notification.id} className="flex gap-3 py-3">
                    <Bell size={15} style={{ color: notification.read_at ? "var(--text-muted)" : "var(--brand-primary)" }} />
                    <div>
                      <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>{notification.title}</p>
                      <p className="text-xs" style={{ color: "var(--text-muted)" }}>{notification.body}</p>
                      <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>{timeAgo(notification.created_at)}</p>
                    </div>
                  </li>
                ))}
            </ul>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Career passport</h2>
              <Link href="/career" className="link text-xs">Open <ArrowRight size={12} className="inline" /></Link>
            </div>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{passport.passport?.programme ?? "Add your programme to unlock graduate matches"}</p>
            <div className="mt-4">
              <MilestoneList milestones={passport.milestones ?? []} initialReadiness={passport.passport?.readiness ?? 0} />
            </div>
          </section>

          <section className="card p-5">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Profile checklist</h2>
            <ul className="mt-3 space-y-2">
              {(candidate.completeness?.missing ?? []).length === 0 ? (
                <li className="text-sm" style={{ color: "var(--color-success)" }}>Your profile is complete.</li>
              ) : (candidate.completeness?.missing ?? []).map((item: string) => (
                <li key={item} className="flex items-center justify-between text-sm">
                  <span style={{ color: "var(--text-secondary)" }}>{item.replace(/_/g, " ")}</span>
                  <Link href="/profile" className="link text-xs">Add</Link>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <section data-widget="interviews" className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Upcoming interviews</h2>
          {interviews.interviews.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No interviews scheduled.</p> : interviews.interviews.slice(0, 4).map((interview) => (
            <p key={interview.id} className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{interview.job_title} · {new Date(interview.scheduled_at).toLocaleString("en-GB")}</p>
          ))}
        </section>
        <section data-widget="assessments" className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Assessments</h2>
          {assessments.assessments.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No pending assessments.</p> : assessments.assessments.slice(0, 4).map((assessment) => (
            <p key={assessment.id} className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{assessment.title} · {assessment.job_title}</p>
          ))}
        </section>
        <section data-widget="messages" className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Messages</h2>
          {threads.threads.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No employer messages.</p> : threads.threads.slice(0, 4).map((thread) => (
            <p key={thread.thread_id} className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{thread.job_title} · {thread.unread > 0 ? thread.unread + " unread" : "read"}</p>
          ))}
        </section>
        <section data-widget="saved" className="card p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Saved jobs</h2>
          {savedJobDetails.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>Save jobs from any vacancy page.</p> : (
            <ul className="mt-2 space-y-2">{savedJobDetails.map((job: any) => <li key={job.id} className="text-sm"><Link className="link" href={"/jobs/" + job.id}>{job.title}</Link> <span style={{ color: "var(--text-muted)" }}>· {job.companyName}</span></li>)}</ul>
          )}
        </section>
        <section data-widget="salary" className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Salary insight</h2>
          {salaryInsight?.suppressed ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>Add a headline and more data to see market pay.</p> : (
            <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>Median {salaryInsight.median?.toLocaleString()} {salaryInsight.currency} · p75 {salaryInsight.p75?.toLocaleString()}</p>
          )}
          <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>Referral code: {referrals.referral?.code ?? "—"}{referrals.referral?.conversions ? " · " + referrals.referral.conversions + " conversions" : ""}</p>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Passkeys: {passkeys.passkeys.length} · <Link className="link" href="/settings/security">manage security</Link></p>
        </section>
        <section data-widget="recommendations" className="card p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Recommended jobs</h2>
          {recommendations.jobs.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>Add skills to unlock recommendations.</p> : (
            <ul className="mt-2 space-y-2">{recommendations.jobs.map((job: any) => <li key={job.id} className="text-sm"><Link className="link" href={"/jobs/" + job.id}>{job.title}</Link> <span style={{ color: "var(--text-muted)" }}>· {job.companyName} · {job.location?.city ?? job.location?.country ?? ""}</span></li>)}</ul>
          )}
        </section>
        <section data-widget="invitations" className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Invitations</h2>
          {invitations.invitations.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No recruiter invitations.</p> : invitations.invitations.slice(0, 4).map((invitation) => (
            <div key={invitation.id} className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              <p>{invitation.job_title}</p>
              {invitation.status === "pending" ? <InvitationActions invitationId={invitation.id} /> : <span className="text-xs" style={{ color: "var(--text-muted)" }}>{invitation.status}</span>}
            </div>
          ))}
        </section>
        <section data-widget="documents" className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Documents</h2>
          {(candidate.documents ?? []).length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>Upload a CV in the document studio.</p> : (candidate.documents ?? []).slice(0, 4).map((document: any) => <p key={document.id} className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{document.filename} · {document.kind}</p>)}
          <Link href="/cv" className="link mt-2 inline-block text-xs">Open document studio</Link>
        </section>
        <section data-widget="activity" className="card p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Recent activity</h2>
          {notifications.notifications.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No recent activity.</p> : notifications.notifications.slice(0, 5).map((item: any) => <p key={item.id} className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>{item.title}</p>)}
        </section>
        <section data-widget="skills" className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Skills gap</h2>
          {skillGaps.length === 0 ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>Your profile covers the skills in the recommended roles.</p> : (
            <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>{skillGaps.map((skill) => <li key={skill}>{skill}</li>)}</ul>
          )}
          <Link href="/profile" className="link mt-2 inline-block text-xs">Update skills</Link>
        </section>
        <section data-widget="subscription" className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Plan</h2>
          <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>Free candidate plan</p>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Unlimited applications and saved jobs.</p>
          <Link href="/pricing" className="link mt-2 inline-block text-xs">See paid options</Link>
        </section>
        <section className="card p-5">
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Calendar</h2>
          <p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>{interviews.interviews.length} upcoming interview{interviews.interviews.length === 1 ? "" : "s"}.</p>
          <Link href="/dashboard/calendar" className="link mt-2 inline-block text-xs">Open calendar</Link>
        </section>
      </div>
    </div>
  );
}
