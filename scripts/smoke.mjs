#!/usr/bin/env node
/**
 * End-to-end platform smoke test against the running gateway.
 * Exercises: auth, org provisioning (event-driven), job publishing, search indexing,
 * candidate profile completeness, applications, ATS pipeline, notifications, billing quotes.
 */
const BASE = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
const API = BASE + "/api/v1";
let pass = 0;
let fail = 0;
const failures = [];

function check(name, condition, detail = "") {
  if (condition) { pass++; console.log("  PASS  " + name); }
  else { fail++; failures.push(name + (detail ? " — " + detail : "")); console.log("  FAIL  " + name + (detail ? " — " + detail : "")); }
}

async function call(method, path, body, token) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { status: res.status, body: json };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeoutMs = 20000, intervalMs = 800) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await fn();
    if (value) return value;
    await sleep(intervalMs);
  }
  return null;
}

async function main() {
  const stamp = Date.now();
  console.log("Dexxa Jobs OS — end-to-end smoke\n");

  console.log("1. Platform health");
  const status = await call("GET", "/status");
  check("gateway status responds", status.status === 200);
  check("all services operational", status.body?.status === "operational", JSON.stringify(status.body?.unavailable));

  console.log("2. Employer registration and provisioning");
  const employerEmail = "employer." + stamp + "@dexxa.test";
  const reg = await call("POST", "/auth/register", {
    email: employerEmail, password: "EnterprisePass1!", fullName: "Amina Yusuf",
    kind: "employer", country: "NG", locale: "en", acceptedTerms: true,
  });
  check("employer registered", reg.status === 201, "status " + reg.status);

  const employerLogin = await waitFor(async () => {
    const r = await call("POST", "/auth/login", { email: employerEmail, password: "EnterprisePass1!" });
    return r.status === 200 && r.body.user.organisationId ? r.body : null;
  }, 15000);
  check("organisation provisioned by event consumer", Boolean(employerLogin?.user?.organisationId));
  const employerToken = employerLogin?.tokens?.accessToken;
  const orgId = employerLogin?.user?.organisationId;

  const me = await call("GET", "/employers/me", undefined, employerToken);
  check("employer profile reachable", me.status === 200 && me.body.organisation?.id === orgId);

  const patch = await call("PATCH", "/employers/" + orgId, {
    description: "Pan-African technology company building employment infrastructure.",
    industry: "technology", sizeBand: "51-200", city: "Lagos",
  }, employerToken);
  check("organisation profile updated", patch.status === 200);

  console.log("3. Job creation and publishing");
  const jobTitle = "Staff Platform Engineer " + stamp;
  const created = await call("POST", "/jobs", {
    title: jobTitle,
    description: "We are looking for a staff platform engineer to design and operate the infrastructure behind our hiring platform. You will own reliability, observability and developer experience across services.",
    summary: "Own reliability and developer experience for a distributed platform.",
    employmentType: "full_time", arrangement: "remote", experienceLevel: "senior",
    industry: "technology", occupation: "platform engineering",
    skills: ["Kubernetes", "PostgreSQL", "Observability"],
    locations: [{ country: "NG", city: "Lagos", isRemote: true, remoteScope: "worldwide" }],
    salary: { min: 18000000, max: 24000000, currency: "NGN", period: "month" },
    benefits: ["health_insurance", "remote_allowance"],
    requirements: ["8+ years platform engineering"], responsibilities: ["Own platform reliability"],
    isGraduateFriendly: false, accessibilityFriendly: true,
  }, employerToken);
  check("job created", created.status === 201, JSON.stringify(created.body).slice(0, 160));
  const jobId = created.body?.job?.id;

  const published = await call("POST", "/jobs/" + jobId + "/publish", {}, employerToken);
  check("job published", published.status === 200 && published.body.status === "published");

  const detail = await call("GET", "/jobs/" + jobId);
  check("public job detail", detail.status === 200 && detail.body.job.title === jobTitle);
  check("salary present in listing", detail.body?.job?.salaryMin === 18000000);

  console.log("4. Search indexing");
  const searchHit = await waitFor(async () => {
    const r = await call("GET", "/search/jobs?q=platform%20engineer&limit=10");
    return r.body?.jobs?.some((j) => j.id === jobId) ? r.body : null;
  }, 25000);
  check("published job indexed and searchable", Boolean(searchHit));
  check("facets returned", Array.isArray(searchHit?.facets?.employmentType));
  const suggest = await call("GET", "/search/suggest?q=platform");
  check("autocomplete responds", suggest.status === 200 && Array.isArray(suggest.body.suggestions));

  console.log("5. Candidate profile");
  const candidateEmail = "student." + stamp + "@dexxa.test";
  const candidateReg = await call("POST", "/auth/register", {
    email: candidateEmail, password: "CandidatePass1!", fullName: "Ifeoma Nwosu",
    kind: "student", country: "NG", locale: "en", acceptedTerms: true,
  });
  check("student registered", candidateReg.status === 201);
  await sleep(1500);
  const candidateLogin = await call("POST", "/auth/login", { email: candidateEmail, password: "CandidatePass1!" });
  const candidateToken = candidateLogin.body?.tokens?.accessToken;
  check("student signed in", candidateLogin.status === 200);

  const profile = await call("PUT", "/candidates/me", {
    headline: "Final-year Computer Science student and backend engineer",
    summary: "I build reliable backend services and have shipped two production APIs used by student communities.",
    country: "NG", city: "Enugu", visibility: "recruiters", openToWork: true,
    salaryMin: 400000, salaryMax: 700000, currency: "NGN", salaryPeriod: "month",
  }, candidateToken);
  check("candidate profile updated", profile.status === 200);

  await call("POST", "/candidates/me/experiences", {
    title: "Backend Engineering Intern", company: "DexxaByte", startDate: "2025-06-01", isCurrent: true,
  }, candidateToken);
  await call("POST", "/candidates/me/educations", {
    institution: "University of Nigeria, Nsukka", qualification: "BSc", fieldOfStudy: "Computer Science", endYear: 2026,
  }, candidateToken);
  for (const skill of ["TypeScript", "PostgreSQL", "Node.js"]) {
    await call("POST", "/candidates/me/skills", { skill, level: "advanced" }, candidateToken);
  }
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF").toString("base64");
  const doc = await call("POST", "/candidates/me/documents", {
    kind: "resume", filename: "ifeoma-cv.pdf", contentType: "application/pdf", dataBase64: pdf,
  }, candidateToken);
  check("CV upload validated and stored", doc.status === 201, JSON.stringify(doc.body).slice(0, 240));

  const passport = await call("GET", "/career/passport", undefined, candidateToken);
  check("career passport provisioned", passport.status === 200 && typeof passport.body.passport?.readiness === "number");

  console.log("6. Application and ATS");
  const application = await call("POST", "/applications", {
    jobId, coverLetter: "I would love to join your platform team.", answers: [], consent: true,
  }, candidateToken);
  check("application submitted", application.status === 201, JSON.stringify(application.body).slice(0, 160));
  const applicationId = application.body?.application?.id;

  const duplicate = await call("POST", "/applications", { jobId, answers: [], consent: true }, candidateToken);
  check("duplicate application rejected", duplicate.status === 409);

  await waitFor(async () => {
    const r = await call("GET", "/org/applications?jobId=" + jobId, undefined, employerToken);
    return r.body?.applications?.length > 0 ? r : null;
  }, 10000);

  const pipeline = await call("GET", "/org/applications?jobId=" + jobId, undefined, employerToken);
  check("employer sees application", pipeline.status === 200 && pipeline.body.applications.length === 1);

  const shortlist = await call("PATCH", "/applications/" + applicationId + "/status", {
    status: "shortlisted", note: "Strong portfolio",
  }, employerToken);
  check("candidate shortlisted", shortlist.status === 200 && shortlist.body.status === "shortlisted");

  const invalidTransition = await call("PATCH", "/applications/" + applicationId + "/status", { status: "hired" }, employerToken);
  check("invalid pipeline transition blocked", invalidTransition.status === 422);

  console.log("7. Notifications");
  const notifications = await waitFor(async () => {
    const r = await call("GET", "/notifications", undefined, candidateToken);
    return r.body?.notifications?.some((n) => n.title.includes("shortlisted")) ? r.body : null;
  }, 15000);
  check("candidate notified of shortlist", Boolean(notifications));
  check("welcome notification delivered", notifications?.notifications?.some((n) => n.type === "welcome"));

  console.log("8. Billing");
  const plan = await call("GET", "/billing/plans?country=NG");
  check("pricing plans published", plan.status === 200 && plan.body.plans.length > 0);
  const quote = await call("POST", "/billing/quote", { country: "NG", code: "job_featured", quantity: 3, promoCode: "LAUNCH10" });
  check("quote computed with tax and discount", quote.status === 200 && (quote.body?.quote?.total ?? 0) > 0 && (quote.body?.quote?.discount ?? 0) > 0);
  check("tax derived from versioned rule", quote.body?.quote?.taxRate === 0.075);

  console.log("9. Failure isolation");
  const degraded = await call("GET", "/search/jobs?q=doesnotmatter&limit=1");
  check("search remains independent of other services", degraded.status === 200);

  console.log("\n" + "-".repeat(56));
  console.log("Result: " + pass + " passed, " + fail + " failed");
  if (fail > 0) {
    console.log("Failures:");
    for (const f of failures) console.log("  - " + f);
    process.exitCode = 1;
  }
}

main().catch((err) => { console.error("SMOKE CRASHED", err); process.exitCode = 1; });
