"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Job { id: string; title: string; companyName: string; salaryMin: number | null; salaryMax: number | null; currency: string | null; salaryPeriod: string | null; employmentType: string; arrangement: string; experienceLevel: string; locations: Array<{ city?: string; country?: string }>; skills: string[]; postedAt?: string; closesAt?: string }

export default function CompareJobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let ids: string[] = [];
    try { ids = JSON.parse(localStorage.getItem("dexxa-compare") ?? "[]"); } catch { ids = []; }
    if (ids.length === 0) { setLoading(false); return; }
    Promise.all(ids.map((id) => fetch("/api/jobs/" + id).then((res) => res.json()).catch(() => null)))
      .then((results) => setJobs(results.map((result) => result?.job).filter(Boolean)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="container-page py-12 text-sm">Loading comparison…</div>;
  if (jobs.length === 0) return <div className="container-page py-12"><p className="text-sm">No jobs selected. Use “Compare” on up to three job pages.</p><Link className="link mt-2 inline-block text-sm" href="/jobs">Browse jobs</Link></div>;

  const rows: Array<[string, (job: Job) => string]> = [
    ["Salary", (job) => job.salaryMin ? [job.salaryMin, job.salaryMax].filter(Boolean).join(" – ") + " " + (job.currency ?? "") + " / " + (job.salaryPeriod ?? "") : "Not disclosed"],
    ["Type", (job) => job.employmentType.replace("_", " ")],
    ["Arrangement", (job) => job.arrangement],
    ["Experience", (job) => job.experienceLevel],
    ["Location", (job) => job.locations?.map((location) => location.city ?? location.country).filter(Boolean).join(", ") || "—"],
    ["Skills", (job) => (job.skills ?? []).join(", ") || "—"],
    ["Posted", (job) => job.postedAt ? new Date(job.postedAt).toLocaleDateString("en-GB") : "—"],
    ["Closes", (job) => job.closesAt ? new Date(job.closesAt).toLocaleDateString("en-GB") : "—"],
  ];

  return (
    <div className="container-page py-8">
      <Link href="/jobs" className="text-xs link">← Back to jobs</Link>
      <h1 className="mt-2 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Compare jobs</h1>
      <div className="card mt-5 overflow-x-auto">
        <table className="table-base">
          <caption className="sr-only">Comparison of selected jobs</caption>
          <thead><tr><th scope="col">Attribute</th>{jobs.map((job) => <th key={job.id} scope="col"><Link className="link" href={"/jobs/" + job.id}>{job.title}</Link><span className="block text-xs font-normal" style={{ color: "var(--text-muted)" }}>{job.companyName}</span></th>)}</tr></thead>
          <tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th>{jobs.map((job) => <td key={job.id}>{value(job)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <button type="button" className="btn btn-secondary btn-sm mt-4" onClick={() => { localStorage.removeItem("dexxa-compare"); setJobs([]); }}>Clear comparison</button>
    </div>
  );
}
